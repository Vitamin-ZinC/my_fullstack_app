import { Worker, type Job } from "bullmq";
import type { Analysis, MediaAsset } from "@prisma/client";
import { normalizeUiLocale, type IkigaiAnswers, type ReportFree } from "@levelup/contracts";
import { env } from "../env.js";
import { prisma } from "../lib/prisma.js";
import { redis } from "../lib/queue.js";
import { generateOpenAiFreeReport, generateOpenAiPremiumReport, readPremiumReport, type PreparedReportAudio } from "../services/aiReport.js";
import { eligiblePremiumAttempt, enqueuePaidPremiumReports, failPremiumAttempt } from "../services/premiumReportQueue.js";
import { allowSampleReport } from "../services/analysisProgress.js";
import { buildFallbackFreeReport, buildFallbackReport } from "../services/report.js";
import { resolveClassicDiagnosticModel } from "../services/reportModel.js";

type Diagnostic = Analysis & { mediaAssets: MediaAsset[] };
type Progress = { progress: number; stage: string; log: string };
const audioKey = (id: string) => `report-audio:v1:${id}`;
const blankAnswers = { love: [], good_at: [], world_needs: [], paid_for: [] };

function mayUseSample(analysis: Analysis) {
  return analysis.reportFormatVersion === 1 && allowSampleReport(env.NODE_ENV, env.DEV_TOOLS_ENABLED, env.AI_REPORT_FALLBACK_ENABLED);
}

async function reportContext(analysis: Diagnostic) {
  return {
    analysisId: analysis.id,
    locale: analysis.locale,
    answers: (analysis.ikigaiAnswers ?? blankAnswers) as IkigaiAnswers,
    mediaAssets: analysis.mediaAssets,
    reportFormatVersion: analysis.reportFormatVersion,
    enhanceClassic: true,
    structuredClassicCareer: true,
    reportModel: await resolveClassicDiagnosticModel(analysis)
  };
}

function reportEvent(analysis: Diagnostic, name: string, properties: object = {}) {
  return prisma.analyticsEvent.create({
    data: {
      name, locale: analysis.locale, sessionId: analysis.sessionId, userId: analysis.userId, analysisId: analysis.id,
      properties: JSON.parse(JSON.stringify(properties))
    }
  }).catch(() => undefined);
}

export async function publishDeferredFreeReport(analysis: Diagnostic, onProgress: (progress: Progress) => void, attempt: string) {
  const context = await reportContext(analysis);
  const generated = await generateOpenAiFreeReport({ ...context, onProgress, completionAttemptNonce: attempt });
  const fallback = !generated && mayUseSample(analysis) ? buildFallbackReport(context.answers, normalizeUiLocale(analysis.locale)) : null;
  const report = generated?.report ?? (fallback && buildFallbackFreeReport(fallback, normalizeUiLocale(analysis.locale)));
  if (!report) throw new Error("Free report generation did not produce a report");
  const promptVersion = generated?.promptVersion ?? analysis.reportVersion;
  const model = generated?.model ?? "fallback";
  if (generated?.audioEvidence.transcript) {
    // Keep reusable derived audio evidence briefly. A later purchase can read the original upload.
    await redis.set(audioKey(analysis.id), JSON.stringify(generated.audioEvidence), "EX", 60 * 60).catch(() => undefined);
  }
  const published = await prisma.$transaction(async tx => {
    const saved = await tx.analysis.updateMany({
      where: { id: analysis.id, status: "PROCESSING", premiumReportStatus: "PENDING" },
      data: { status: "DONE", completedAt: new Date(), reportFree: report, reportVersion: promptVersion, errorMessage: null }
    });
    if (!saved.count) return false;
    await tx.report.create({
      data: { analysisId: analysis.id, tier: "FREE", language: analysis.locale, output: report, promptVersion, model }
    });
    return true;
  });
  if (published) {
    await reportEvent(analysis, "analysis_llm_completion", { tier: "FREE", model, reportFormatVersion: analysis.reportFormatVersion, completions: generated?.telemetry ?? [] });
    await reportEvent(analysis, "analysis_done");
  }
}

async function cachedAudio(analysisId: string): Promise<PreparedReportAudio | undefined> {
  const serialized = await redis.get(audioKey(analysisId)).catch(() => null);
  if (!serialized) return undefined;
  try { return JSON.parse(serialized) as PreparedReportAudio; } catch { return undefined; }
}

type PremiumJob = { analysisId: string; revision: number };

async function publishPremiumReport(job: Job<PremiumJob>) {
  const attempt = job.data;
  const where = eligiblePremiumAttempt(attempt);
  const claimed = await prisma.analysis.updateMany({
    where: { ...where, premiumReportStatus: { in: ["PENDING", "PROCESSING"] } },
    data: { premiumReportStatus: "PROCESSING" }
  });
  if (!claimed.count) return;
  const analysis = await prisma.analysis.findUniqueOrThrow({ where: { id: attempt.analysisId }, include: { mediaAssets: true } });
  if (!analysis.reportFree) throw new Error("Premium report requires a saved free report");
  const context = await reportContext(analysis);
  const generated = await generateOpenAiPremiumReport({
    ...context,
    audioEvidence: await cachedAudio(analysis.id),
    completionAttemptNonce: `premium-${attempt.revision}-${job.attemptsMade}`
  }, { report: analysis.reportFree as ReportFree, promptVersion: analysis.reportVersion });
  const report = readPremiumReport(generated?.report
    ?? (mayUseSample(analysis) ? buildFallbackReport(context.answers, normalizeUiLocale(analysis.locale)) : null),
    normalizeUiLocale(analysis.locale), analysis.reportFormatVersion);
  if (!report) throw new Error("Generated premium report does not match the pinned format");
  const published = await prisma.$transaction(async tx => {
    const saved = await tx.analysis.updateMany({
      where: { ...where, premiumReportStatus: "PROCESSING" },
      data: { reportFull: report, premiumReportStatus: "DONE" }
    });
    if (!saved.count) return false;
    await tx.report.create({
      data: {
        analysisId: analysis.id, tier: "FULL", language: analysis.locale, output: report,
        promptVersion: generated?.promptVersions.full ?? analysis.reportVersion, model: generated?.model ?? "fallback"
      }
    });
    return true;
  });
  if (published) {
    await redis.del(audioKey(analysis.id)).catch(() => undefined);
    await reportEvent(analysis, "analysis_llm_completion", {
      tier: "FULL", model: generated?.model ?? "fallback", promptVersions: generated?.promptVersions,
      reportFormatVersion: analysis.reportFormatVersion, completions: generated?.telemetry ?? []
    });
    await reportEvent(analysis, "premium_report_done");
  }
}

export function startPremiumReportWorker() {
  const worker = new Worker<PremiumJob>("premium-report", publishPremiumReport, { connection: redis, concurrency: 1 });
  worker.on("failed", (job) => {
    if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
      failPremiumAttempt(job.data).catch(() => console.error("Could not record premium report failure"));
    }
  });
  let sweeping = false;
  const sweep = async () => {
    if (sweeping) return;
    sweeping = true;
    try { await enqueuePaidPremiumReports(); }
    catch { console.error("Could not enqueue paid premium reports"); }
    finally { sweeping = false; }
  };
  void sweep();
  const timer = setInterval(sweep, 5_000);
  timer.unref();
  return worker;
}
