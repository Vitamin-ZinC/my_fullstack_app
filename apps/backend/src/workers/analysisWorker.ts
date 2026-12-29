import { Worker } from "bullmq";
import { redis } from "../lib/queue.js";
import { emitProgress } from "../lib/progress.js";
import { prisma } from "../lib/prisma.js";
import { env } from "../env.js";
import { buildFallbackFreeReport, buildFallbackReport } from "../services/report.js";
import { normalizeUiLocale, type PremiumReport } from "@levelup/contracts";
import { generateOpenAiReport, readPremiumReport } from "../services/aiReport.js";
import { allowSampleReport, publicReportFailureMessage } from "../services/analysisProgress.js";
import { sendDueTelegramReminders } from "../services/telegramBot.js";
import { sendDueCoachingTelegramNotifications } from "../services/coachingTelegramDelivery.js";
import { processTelegramCommunityUpdate, sendDueTelegramCommunityPosts, type TelegramCommunityUpdate } from "../services/telegramCommunityBot.js";
import { retryPartnerCoreEvents } from "../services/partnerCore.js";
import { resolveClassicDiagnosticModel } from "../services/reportModel.js";
import { publishDeferredFreeReport, startPremiumReportWorker } from "./deferredReports.js";

export const worker = new Worker("analysis", async (job) => {
  const { analysisId } = job.data as { analysisId: string };
  const analysis = await prisma.analysis.findUniqueOrThrow({
    where: { id: analysisId },
    include: { mediaAssets: true }
  });
  if (analysis.premiumReportStatus && analysis.status === "DONE") return;
  await prisma.analysis.update({ where: { id: analysisId }, data: { status: "PROCESSING" } });
  await emitProgress(analysisId, { progress: 5, log: "Analysis worker started", stage: "processing" });
  if (analysis.premiumReportStatus) {
    let progress = Promise.resolve();
    try {
      await publishDeferredFreeReport(analysis, event => {
        progress = progress.then(() => emitProgress(analysisId, event)).catch(() => undefined);
      }, `free-${job.id}-${job.attemptsMade}`);
    } finally { await progress; }
    await emitProgress(analysisId, { status: "DONE", progress: 100, log: "Report is ready" });
    return;
  }
  const answers = analysis.ikigaiAnswers as any;
  const allowFallbackReport = analysis.reportFormatVersion === 1 && allowSampleReport(env.NODE_ENV, env.DEV_TOOLS_ENABLED, env.AI_REPORT_FALLBACK_ENABLED);
  const fallback = allowFallbackReport ? buildFallbackReport(answers, normalizeUiLocale(analysis.locale)) : null;
  let report: PremiumReport | null = fallback;
  let reportFree = fallback ? buildFallbackFreeReport(fallback, normalizeUiLocale(analysis.locale)) : null;
  let reportModel = allowFallbackReport ? "fallback" : "";
  let reportPromptVersion = analysis.reportVersion;
  let freePromptVersion = analysis.reportVersion;
  let fullPromptVersion = analysis.reportVersion;
  let fallbackReason: string | null = allowFallbackReport ? "AI report was prebuilt as fallback before LLM generation" : null;
  let reportProgressQueue = Promise.resolve();
  const queueReportProgress = (event: { progress: number; stage: string; log: string }) => {
    reportProgressQueue = reportProgressQueue.then(() => emitProgress(analysisId, event));
    return reportProgressQueue;
  };

  try {
    await emitProgress(analysisId, { progress: 7, log: "Preparing AI report generation...", stage: "ai" });
    const generated = await generateOpenAiReport({
      analysisId,
      locale: analysis.locale,
      answers,
      mediaAssets: analysis.mediaAssets,
      reportFormatVersion: analysis.reportFormatVersion,
      enhanceClassic: true,
      structuredClassicCareer: true,
      reportModel: await resolveClassicDiagnosticModel(analysis),
      onProgress: queueReportProgress
    });
    await reportProgressQueue;
    if (generated) {
      report = generated.report;
      reportFree = generated.reportFree;
      reportModel = generated.model;
      reportPromptVersion = generated.promptVersion;
      freePromptVersion = generated.promptVersions.free;
      fullPromptVersion = generated.promptVersions.full;
      fallbackReason = null;
      await emitProgress(analysisId, {
        progress: 98,
        stage: "ai",
        log: `AI report generated (${generated.mediaSignals.audioTranscript ? "audio transcript" : "no audio transcript"}, ${generated.mediaSignals.audioMetrics ? "voice metrics" : "no voice metrics"}, ${generated.mediaSignals.photoInput ? "photo" : "no photo"})`
      });
      await prisma.analyticsEvent.create({
        data: {
          name: "analysis_llm_completion",
          locale: analysis.locale,
          sessionId: analysis.sessionId,
          userId: analysis.userId,
          analysisId,
          properties: JSON.parse(JSON.stringify({
            model: generated.model,
            promptVersions: generated.promptVersions,
            reportFormatVersion: analysis.reportFormatVersion,
            splitPipeline: true,
            roleGeneration: generated.roleGeneration,
            completions: generated.telemetry
          }))
        }
      }).catch((error) => {
        console.error("Failed to persist LLM completion telemetry", {
          analysisId,
          error: error instanceof Error ? error.message : String(error)
        });
      });
    } else {
      if (!allowFallbackReport) {
        throw new Error("AI report generation is not configured");
      }
      fallbackReason = "AI report generation is not configured";
      await emitProgress(analysisId, { progress: 98, stage: "fallback", log: "AI is not configured; using fallback report" });
    }
  } catch (error) {
    await reportProgressQueue.catch(() => undefined);
    const message = error instanceof Error ? error.message : "AI report generation failed";
    if (!allowFallbackReport) {
      await emitProgress(analysisId, { progress: 98, stage: "failed", log: publicReportFailureMessage(analysis.locale) });
      throw error;
    }
    fallbackReason = message;
    await emitProgress(analysisId, { progress: 98, stage: "fallback", log: `${message}; using fallback report` });
  }

  if (!report || !reportFree) {
    throw new Error("AI report generation did not produce a report");
  }
  report = readPremiumReport(report, normalizeUiLocale(analysis.locale), analysis.reportFormatVersion);
  if (!report) throw new Error("Generated premium report does not match the pinned format");

  await prisma.analysis.update({
    where: { id: analysisId },
    data: {
      status: "DONE",
      reportFree,
      reportFull: report,
      reportVersion: reportPromptVersion,
      completedAt: new Date()
    }
  });

  await prisma.report.upsert({
    where: { analysisId_tier_language: { analysisId, tier: "FREE", language: analysis.locale } },
    update: { output: reportFree, promptVersion: freePromptVersion, model: reportModel },
    create: {
      analysisId,
      tier: "FREE",
      language: analysis.locale,
      promptVersion: freePromptVersion,
      model: reportModel,
      output: reportFree
    }
  });

  await prisma.report.upsert({
    where: { analysisId_tier_language: { analysisId, tier: "FULL", language: analysis.locale } },
    update: { output: report, promptVersion: fullPromptVersion, model: reportModel },
    create: {
      analysisId,
      tier: "FULL",
      language: analysis.locale,
      promptVersion: fullPromptVersion,
      model: reportModel,
      output: report
    }
  });

  if (fallbackReason || reportModel === "fallback") {
    await prisma.analyticsEvent.create({
      data: {
        name: "analysis_report_fallback_used",
        locale: analysis.locale,
        sessionId: analysis.sessionId,
        userId: analysis.userId,
        analysisId,
        properties: JSON.parse(JSON.stringify({
          model: reportModel,
          reason: fallbackReason ?? "fallback report model persisted"
        }))
      }
    });
  }

  await prisma.analyticsEvent.create({
    data: {
      name: "analysis_done",
      locale: analysis.locale,
      sessionId: analysis.sessionId,
      userId: analysis.userId,
      analysisId
    }
  });

  await emitProgress(analysisId, { status: "DONE", progress: 100, log: "Report is ready" });
}, {
  connection: redis,
  concurrency: env.ANALYSIS_WORKER_CONCURRENCY
});

export const premiumWorker = startPremiumReportWorker();

export const telegramCommunityWorker = new Worker("telegram-community", async (job) => {
  await processTelegramCommunityUpdate(job.data as TelegramCommunityUpdate);
}, {
  connection: redis,
  concurrency: 2
});

worker.on("failed", async (job, error) => {
  if (!job) return;
  const maxAttempts = job.opts.attempts ?? 1;
  if (job.attemptsMade >= maxAttempts) {
    const failed = await prisma.analysis.update({
      where: { id: job.data.analysisId },
      data: { status: "FAILED", errorMessage: error.message },
      select: { locale: true }
    });
    await emitProgress(job.data.analysisId, { status: "FAILED", progress: 100, log: publicReportFailureMessage(failed.locale) });
  }
});

telegramCommunityWorker.on("failed", (job, error) => {
  console.error("Telegram community job failed", {
    jobId: job?.id,
    attemptsMade: job?.attemptsMade,
    error: error.message
  });
});

const telegramReminderTimer = setInterval(() => {
  sendDueTelegramReminders().catch((error) => {
    console.error("Telegram reminder sweep failed", error);
  });
  sendDueTelegramCommunityPosts().catch((error) => {
    console.error("Telegram community sweep failed", error);
  });
}, 60 * 1000);
telegramReminderTimer.unref?.();

const coachingTelegramTimer = setInterval(() => {
  sendDueCoachingTelegramNotifications().catch(() => console.error("Coaching Telegram sweep failed"));
}, 20_000);
coachingTelegramTimer.unref?.();

const partnerCoreRetryTimer = setInterval(() => {
  retryPartnerCoreEvents().catch((error) => {
    console.error("Partner Core event retry failed", error);
  });
}, 2 * 60 * 1000);
partnerCoreRetryTimer.unref?.();
