import type { FastifyInstance } from "fastify";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { z } from "zod";
import { env } from "../env.js";
import { getRequestedLocale, requireAdmin, requireAnalysisAccess, requireSession } from "../lib/auth.js";
import { analysisQueue } from "../lib/queue.js";
import { subscribeProgress } from "../lib/progress.js";
import { prisma } from "../lib/prisma.js";
import { createMediaUploadUrls, readMediaAssetBuffer, verifyRequiredMedia } from "../services/media.js";
import { validatePhotoBuffer } from "../services/imageValidation.js";
import {
  photoSuitabilityHttpStatus,
  validateAnalysisPhotoSuitability,
  type PhotoSuitabilityResult
} from "../services/photoSuitability.js";
import {
  audioSuitabilityHttpStatus,
  validateAnalysisAudioSuitability,
  type AudioSuitabilityResult
} from "../services/audioSuitability.js";
import { normalizeFreeReportValue, readPremiumReport } from "../services/aiReport.js";
import { publicReportFailureMessage, resolveAnalysisProgress } from "../services/analysisProgress.js";
import { sendReportEmail } from "../services/email.js";
import { buildFallbackFreeReport, buildFallbackReport } from "../services/report.js";
import { isCareerRoadmapVersion, normalizeUiLocale } from "@levelup/contracts";
import { recordTrafficConversion, recordTrafficReportPaid } from "../services/webTraffic.js";
import { handleReferralSignup } from "../services/partnerCore.js";
import { resolveNewReportFormat } from "../services/reportFormat.js";
import { deferredPremiumEnabled, resetFailedPremiumReport } from "../services/premiumReportQueue.js";

const ikigaiAnswersSchema = z.object({
  love: z.array(z.string()),
  good_at: z.array(z.string()),
  world_needs: z.array(z.string()),
  paid_for: z.array(z.string())
});

const clientMetricsSchema = z.object({
  voiceDurationSeconds: z.number().positive().max(300).optional()
}).optional();

const contactEmailSchema = z.object({
  email: z.string().trim().email().max(254),
  referralCode: z.string().trim().max(120).optional()
});

const audioMimeTypeSchema = z.enum(["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav"]);

export async function analysisRoutes(app: FastifyInstance) {
  app.post("/api/analyses", async (request, reply) => {
    const session = await requireSession(request, reply);
    if (!session) return;
    const parsedBody = z.object({
      locale: z.string().optional(),
      audioConsent: z.literal(true),
      audioMimeType: audioMimeTypeSchema.optional().default("audio/webm"),
      pilotReferralCode: z.string().trim().max(120).optional(),
      reportPreview: z.literal("alma-job").optional()
    }).safeParse(request.body ?? {});
    if (!parsedBody.success) {
      return reply.code(400).send({
        error: "Подтвердите согласие на обработку аудиозаписи и персональных данных.",
        code: "AUDIO_CONSENT_REQUIRED"
      });
    }
    const body = parsedBody.data;
    const locale = (body.locale ?? session.locale ?? getRequestedLocale(request)).slice(0, 12);
    const media = await createMediaUploadUrls(body.audioMimeType);
    const consentedAt = new Date();
    const reportFormatVersion = await resolveNewReportFormat(request.headers["x-admin-session"], {
      referralCode: body.pilotReferralCode,
      preview: body.reportPreview
    });
    const deferPremium = env.NODE_ENV !== "production" || await deferredPremiumEnabled();
    const analysis = await prisma.analysis.create({
      data: {
        sessionId: session.id,
        userId: session.userId,
        locale,
        reportFormatVersion,
        ...(deferPremium ? { premiumReportStatus: "PENDING" } : {}),
        audioConsentAt: consentedAt,
        audioKey: media.audioKey,
        photoKey: media.photoKey,
        status: "PENDING",
        mediaAssets: {
          create: [
            { type: "AUDIO", key: media.audioKey, mimeType: body.audioMimeType },
            { type: "PHOTO", key: media.photoKey, mimeType: "image/jpeg" }
          ]
        }
      }
    });
    await prisma.analyticsEvent.create({
      data: {
        name: "analysis_created",
        locale,
        sessionId: session.id,
        userId: session.userId,
        analysisId: analysis.id,
        properties: {
          reportFormatVersion,
          audioConsentAt: consentedAt.toISOString(),
          legalRevision: "2026-07-29",
          privacyPolicyPath: "/privacy",
          publicOfferPath: "/offer"
        }
      }
    });
    await recordTrafficConversion(request, "DIAGNOSTIC_STARTED", `analysis:${analysis.id}`);
    return {
      analysisId: analysis.id,
      audioUploadUrl: media.audioUploadUrl,
      photoUploadUrl: media.photoUploadUrl
    };
  });

  app.post("/api/analyses/:id/confirm", async (request, reply) => {
    const params = z.object({ id: z.string() }).parse(request.params);
    const access = await requireAnalysisAccess(request, reply, params.id);
    if (!access) return;
    const body = z.object({ ikigaiAnswers: ikigaiAnswersSchema, clientMetrics: clientMetricsSchema }).parse(request.body);
    if (!access.analysis.audioConsentAt || !access.analysis.faceConsentAt) {
      return reply.code(409).send({
        error: "Перед запуском анализа подтвердите согласие на обработку аудиозаписи и изображения лица.",
        code: "MEDIA_CONSENT_REQUIRED"
      });
    }
    const deferredJobId = access.analysis.premiumReportStatus ? `free-${params.id}` : undefined;
    if (deferredJobId && (access.analysis.status === "DONE" || access.analysis.status === "PROCESSING")) {
      return { status: access.analysis.status === "DONE" ? "done" : "queued", jobId: deferredJobId };
    }
    const answersWithMetrics = body.clientMetrics
      ? { ...body.ikigaiAnswers, clientMetrics: body.clientMetrics }
      : body.ikigaiAnswers;
    const audioStatus = await validateAnalysisAudioSuitability(params.id, access.analysis.locale);
    await trackAudioSuitabilityResult(access, audioStatus);
    if (!audioStatus.ok) {
      return reply.code(audioSuitabilityHttpStatus(audioStatus)).send({
        error: audioStatus.message,
        code: audioStatus.code,
        retryable: audioStatus.retryable
      });
    }
    const photoStatus = await validateAnalysisPhotoSuitability(params.id, access.analysis.locale);
    if (!photoStatus.ok) {
      await trackPhotoSuitabilityResult(access, photoStatus);
      return reply.code(photoSuitabilityHttpStatus(photoStatus)).send({
        error: photoStatus.message,
        code: photoStatus.code,
        retryable: photoStatus.retryable
      });
    }
    const mediaStatus = await verifyRequiredMedia(params.id);
    if (!mediaStatus.ok) return reply.code(409).send({ error: mediaStatus.reason });
    if (deferredJobId) {
      await prisma.analysis.updateMany({
        where: { id: params.id, status: { in: ["PENDING", "FAILED"] } },
        data: { ikigaiAnswers: answersWithMetrics, status: "QUEUED", jobId: deferredJobId }
      });
    }
    const existing = deferredJobId ? await analysisQueue.getJob(deferredJobId) : undefined;
    if (existing && await existing.isFailed()) {
      await existing.retry().catch(async error => {
        if (await existing.isFailed()) throw error;
      });
    }
    const job = existing ?? await analysisQueue.add("generate-report", { analysisId: params.id }, deferredJobId ? { jobId: deferredJobId } : undefined);
    if (!deferredJobId) {
      await prisma.analysis.update({
        where: { id: params.id },
        data: { ikigaiAnswers: answersWithMetrics, status: "QUEUED", jobId: job.id }
      });
    }
    await prisma.analyticsEvent.create({
      data: {
        name: "questionnaire_completed",
        locale: access.analysis.locale,
        sessionId: access.session.id,
        userId: access.session.userId,
        analysisId: params.id
      }
    });
    return { status: "queued", jobId: job.id };
  });

  app.post("/api/analyses/:id/photo/validate", async (request, reply) => {
    const params = z.object({ id: z.string() }).parse(request.params);
    const access = await requireAnalysisAccess(request, reply, params.id);
    if (!access) return;
    const consent = z.object({ consent: z.literal(true) }).safeParse(request.body ?? {});
    if (!consent.success) {
      return reply.code(400).send({
        error: "Подтвердите согласие на обработку изображения лица и персональных данных.",
        code: "FACE_CONSENT_REQUIRED"
      });
    }
    const consentedAt = access.analysis.faceConsentAt ?? new Date();
    await prisma.analysis.update({
      where: { id: params.id },
      data: { faceConsentAt: consentedAt }
    });
    if (!access.analysis.faceConsentAt) {
      await trackMediaConsent(access, "face", consentedAt);
    }

    const result = await validateAnalysisPhotoSuitability(params.id, access.analysis.locale);
    await trackPhotoSuitabilityResult(access, result);
    if (!result.ok) {
      return reply.code(photoSuitabilityHttpStatus(result)).send({
        error: result.message,
        code: result.code,
        retryable: result.retryable
      });
    }
    return {
      suitable: true,
      cached: result.cached,
      confidence: result.confidence
    };
  });

  app.post("/api/analyses/:id/audio/validate", async (request, reply) => {
    const params = z.object({ id: z.string() }).parse(request.params);
    const access = await requireAnalysisAccess(request, reply, params.id);
    if (!access) return;
    const consent = z.object({ consent: z.literal(true) }).safeParse(request.body ?? {});
    if (!consent.success) {
      return reply.code(400).send({
        error: "Подтвердите согласие на обработку аудиозаписи и персональных данных.",
        code: "AUDIO_CONSENT_REQUIRED"
      });
    }
    const consentedAt = access.analysis.audioConsentAt ?? new Date();
    await prisma.analysis.update({
      where: { id: params.id },
      data: { audioConsentAt: consentedAt }
    });
    if (!access.analysis.audioConsentAt) {
      await trackMediaConsent(access, "audio", consentedAt);
    }

    const result = await validateAnalysisAudioSuitability(params.id, access.analysis.locale);
    await trackAudioSuitabilityResult(access, result);
    if (!result.ok) {
      return reply.code(audioSuitabilityHttpStatus(result)).send({
        error: result.message,
        code: result.code,
        retryable: result.retryable
      });
    }
    return {
      suitable: true,
      cached: result.cached,
      wordCount: result.wordCount
    };
  });

  app.get("/api/analyses/:id/status", async (request, reply) => {
    const params = z.object({ id: z.string() }).parse(request.params);
    const access = await requireAnalysisAccess(request, reply, params.id);
    if (!access) return;
    const analysis = access.analysis;
    const latestEvent = await prisma.jobEvent.findFirst({
      where: { analysisId: params.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { progress: true, stage: true, log: true }
    });
    const progress = resolveAnalysisProgress(analysis.status, latestEvent?.progress);
    const reportMeta = await buildReportGenerationMeta(params.id, analysis.locale);
    return {
      status: analysis.status,
      reportFormatVersion: analysis.reportFormatVersion,
      progress,
      stage: latestEvent?.stage ?? null,
      log: analysis.status === "FAILED" ? null : latestEvent?.log ?? null,
      jobId: analysis.jobId,
      errorMessage: analysis.status === "FAILED" ? publicReportFailureMessage(analysis.locale) : null,
      reportMeta
    };
  });

  app.get("/api/analyses/:id/report/free", async (request, reply) => {
    const params = z.object({ id: z.string() }).parse(request.params);
    const access = await requireAnalysisAccess(request, reply, params.id);
    if (!access) return;
    const analysis = access.analysis;
    if (analysis.status !== "DONE") return reply.code(409).send({ error: "Analysis not ready" });
    if (!analysis.reportFree) return reply.code(409).send({ error: "Free report is not available" });
    await prisma.analyticsEvent.create({
      data: {
        name: "free_report_viewed",
        locale: analysis.locale,
        sessionId: access.session.id,
        userId: access.session.userId,
        analysisId: params.id
      }
    });
    const reportMeta = await buildReportGenerationMeta(params.id, analysis.locale);
    const answers = ikigaiAnswersSchema.safeParse(analysis.ikigaiAnswers);
    const questionnairePresent = answers.success && Object.values(answers.data).some(values => values.some(value => value.trim()));
    return {
      reportFree: normalizeFreeReportValue(analysis.reportFree, normalizeUiLocale(analysis.locale), questionnairePresent),
      reportFormatVersion: analysis.reportFormatVersion,
      reportMeta
    };
  });

  app.get("/api/analyses/:id/report/full", async (request, reply) => {
    const params = z.object({ id: z.string() }).parse(request.params);
    const access = await requireAnalysisAccess(request, reply, params.id);
    if (!access) return;
    const analysis = access.analysis;
    if (analysis.payment?.status !== "SUCCEEDED") return reply.code(402).send({ error: "Payment required" });
    if (!analysis.reportFull && analysis.premiumReportStatus === "FAILED") {
      return reply.code(409).send({ error: "Premium report generation failed", code: "PREMIUM_REPORT_FAILED" });
    }
    if (!analysis.reportFull && (analysis.premiumReportStatus === "PENDING" || analysis.premiumReportStatus === "PROCESSING")) {
      return reply.code(409).send({ error: "Premium report is being generated", code: "PREMIUM_REPORT_PENDING" });
    }
    if (!analysis.reportFull) return reply.code(409).send({ error: "Full report is not available" });
    await recordTrafficReportPaid(request, analysis.id, analysis.payment);
    const reportFull = readPremiumReport(analysis.reportFull, normalizeUiLocale(analysis.locale), analysis.reportFormatVersion);
    if (!reportFull) {
      return reply.code(409).send({ error: "Career roadmap is not available" });
    }
    await prisma.analyticsEvent.create({
      data: {
        name: "full_report_viewed",
        locale: analysis.locale,
        sessionId: access.session.id,
        userId: access.session.userId,
        analysisId: params.id
      }
    });
    const reportMeta = await buildReportGenerationMeta(params.id, analysis.locale);
    return { reportFull, reportMeta };
  });

  app.post("/api/analyses/:id/report/full/retry", async (request, reply) => {
    const { id } = z.object({ id: z.string() }).parse(request.params);
    const access = await requireAnalysisAccess(request, reply, id);
    if (!access) return;
    const { analysis } = access;
    if (analysis.payment?.status !== "SUCCEEDED") return reply.code(402).send({ error: "Payment required" });
    if (analysis.reportFull) return { status: "DONE" };
    if (!analysis.premiumReportStatus || analysis.status !== "DONE") {
      return reply.code(409).send({ error: "Full report is not available" });
    }
    if (analysis.premiumReportStatus === "FAILED") {
      await resetFailedPremiumReport(id, analysis.premiumReportRevision);
    }
    return { status: "PENDING" };
  });

  app.post("/api/analyses/:id/contact", async (request, reply) => {
    const params = z.object({ id: z.string() }).parse(request.params);
    const access = await requireAnalysisAccess(request, reply, params.id);
    if (!access) return;
    const analysis = access.analysis;
    if (analysis.status !== "DONE") return reply.code(400).send({ error: "Analysis not ready" });

    const body = contactEmailSchema.parse(request.body);
    const email = body.email.toLowerCase();
    const emailDomain = email.split("@")[1] ?? "";

    const { user, created } = await prisma.$transaction(async (tx) => {
      const { count } = await tx.user.createMany({
        data: [{ email, locale: analysis.locale }],
        skipDuplicates: true
      });
      const nextUser = await tx.user.findUniqueOrThrow({ where: { email } });
      const ownsAccount = count === 1 || access.session.userId === nextUser.id;
      if (ownsAccount) {
        await tx.session.update({ where: { id: access.session.id }, data: { userId: nextUser.id } });
        await tx.analysis.update({ where: { id: analysis.id }, data: { userId: nextUser.id } });
        await tx.payment.updateMany({ where: { analysisId: analysis.id }, data: { userId: nextUser.id } });
      }
      await tx.analyticsEvent.create({
        data: {
          name: "contact_email_saved",
          locale: analysis.locale,
          sessionId: access.session.id,
          userId: ownsAccount ? nextUser.id : access.session.userId,
          analysisId: analysis.id,
          properties: { emailDomain }
        }
      });
      return { user: ownsAccount ? nextUser : null, created: count === 1 };
    });

    if (created && user) {
      await recordTrafficConversion(request, "REGISTRATION", `user:${user.id}`);
      await handleReferralSignup({ userId: user.id, email, referralCode: body.referralCode, request }).catch(() => {
        request.log.warn("Report contact referral signup could not be recorded");
      });
    }

    const freeReportUrl = buildAccessUrl(`/report/${analysis.id}/free`, access.session);
    const paymentUrl = buildAccessUrl(`/pay/${analysis.id}`, access.session);
    const reportFree = analysis.reportFree as { profession?: string } | null;
    const emailResult = await sendReportEmail({
      analysisId: analysis.id,
      email,
      freeReportUrl,
      paymentUrl,
      locale: analysis.locale,
      profession: reportFree?.profession
    });

    await prisma.analyticsEvent.create({
      data: {
        name: emailResult.emailSent ? "report_email_sent" : "report_email_failed",
        locale: analysis.locale,
        sessionId: access.session.id,
        userId: user?.id ?? access.session.userId,
        analysisId: analysis.id,
        properties: JSON.parse(JSON.stringify({
          emailDomain,
          emailId: emailResult.emailId,
          error: emailResult.error
        }))
      }
    });

    return {
      ok: true,
      emailSent: emailResult.emailSent,
      emailId: emailResult.emailId,
      error: emailResult.error
    };
  });

  app.get("/api/analyses/:id/stream", async (request, reply) => {
    const params = z.object({ id: z.string() }).parse(request.params);
    const access = await requireAnalysisAccess(request, reply, params.id);
    if (!access) return;
    const latestEvent = await prisma.jobEvent.findFirst({
      where: { analysisId: params.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { progress: true, stage: true, log: true }
    });
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    });
    const unsubscribe = subscribeProgress(params.id, (event) => {
      reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
    });
    const heartbeat = setInterval(() => {
      if (!reply.raw.destroyed) reply.raw.write(": keepalive\n\n");
    }, 15_000);
    heartbeat.unref?.();
    reply.raw.write(`data: ${JSON.stringify({
      status: access.analysis.status,
      progress: resolveAnalysisProgress(access.analysis.status, latestEvent?.progress),
      stage: latestEvent?.stage,
      log: access.analysis.status === "FAILED" ? undefined : latestEvent?.log
    })}\n\n`);
    request.raw.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  app.put("/api/uploads/:key", async (request, reply) => {
    if (!env.LOCAL_UPLOADS_ENABLED && env.NODE_ENV === "production") return reply.code(404).send({ error: "Not found" });
    const params = z.object({ key: z.string() }).parse(request.params);
    if (params.key.includes("/") || params.key.includes("..")) return reply.code(400).send({ error: "Invalid upload key" });
    const contentLength = Number(request.headers["content-length"] ?? 0);
    const contentTypeHeader = request.headers["content-type"];
    const contentType = Array.isArray(contentTypeHeader) ? contentTypeHeader[0] : contentTypeHeader;
    const body = request.body instanceof Buffer ? request.body : Buffer.from([]);
    const existingAsset = await prisma.mediaAsset.findUnique({ where: { key: params.key } });
    if (!existingAsset) return reply.code(404).send({ error: "Upload asset not found" });
    if (existingAsset.type === "PHOTO") {
      const validation = validatePhotoBuffer(body);
      if (!validation.ok) return reply.code(400).send({ error: validation.reason });
    }
    await mkdir(env.LOCAL_UPLOAD_DIR, { recursive: true });
    const uploadRoot = resolve(env.LOCAL_UPLOAD_DIR);
    const uploadPath = resolve(join(uploadRoot, params.key));
    if (!uploadPath.startsWith(`${uploadRoot}${sep}`)) return reply.code(400).send({ error: "Invalid upload key" });
    await writeFile(uploadPath, body);
    const asset = await prisma.mediaAsset.update({
      where: { key: params.key },
      data: {
        status: "UPLOADED",
        size: body.length || (Number.isFinite(contentLength) ? contentLength : undefined),
        mimeType: contentType ?? undefined,
        uploadedAt: new Date(),
        checksum: null,
        verifiedAt: null
      }
    });
    return { ok: true, mediaAssetId: asset.id };
  });

  app.get("/api/uploads/:key", async (request, reply) => {
    if (!env.LOCAL_UPLOADS_ENABLED && env.NODE_ENV === "production") return reply.code(404).send({ error: "Not found" });
    const params = z.object({ key: z.string() }).parse(request.params);
    if (params.key.includes("/") || params.key.includes("..")) return reply.code(400).send({ error: "Invalid upload key" });
    const asset = await prisma.mediaAsset.findUnique({ where: { key: params.key } });
    if (!asset || (asset.status !== "UPLOADED" && asset.status !== "VERIFIED")) {
      return reply.code(404).send({ error: "Upload not found" });
    }
    const body = await readMediaAssetBuffer(params.key);
    if (!body) return reply.code(404).send({ error: "Upload not found" });
    return reply
      .header("Cache-Control", "public, max-age=900")
      .type(asset.mimeType || "application/octet-stream")
      .send(body);
  });

  app.put("/api/dev/uploads/:key", async (request, reply) => {
    return app.inject({
      method: "PUT",
      url: `/api/uploads/${(request.params as { key: string }).key}`,
      headers: request.headers,
      payload: request.body as Buffer
    }).then((response) => reply.code(response.statusCode).send(response.body));
  });

  app.post("/api/dev/analyses/:id/complete", async (request, reply) => {
    if (!env.DEV_TOOLS_ENABLED) return reply.code(404).send({ error: "Not found" });
    const admin = await requireAdmin(request, reply);
    if (!admin) return;
    const params = z.object({ id: z.string() }).parse(request.params);
    const analysis = await prisma.analysis.findUniqueOrThrow({ where: { id: params.id } });
    if (analysis.reportFormatVersion === 2 || isCareerRoadmapVersion(analysis.reportFormatVersion)) {
      return reply.code(409).send({ error: "This format requires real report generation" });
    }
    const answers = ikigaiAnswersSchema.parse(analysis.ikigaiAnswers ?? {
      love: [], good_at: [], world_needs: [], paid_for: []
    });
    const report = buildFallbackReport(answers, normalizeUiLocale(analysis.locale));
    await prisma.analysis.update({
      where: { id: params.id },
      data: {
        status: "DONE",
        reportFree: buildFallbackFreeReport(report, normalizeUiLocale(analysis.locale)),
        reportFull: report,
        completedAt: new Date()
      }
    });
    return { ok: true };
  });
}

type PhotoSuitabilityAccess = {
  analysis: {
    id: string;
    locale: string;
  };
  session: {
    id: string;
    userId: string | null;
  };
};

async function trackPhotoSuitabilityResult(
  access: PhotoSuitabilityAccess,
  result: PhotoSuitabilityResult
) {
  if (result.cached) return;
  const eventName = result.ok
    ? "photo_suitability_accepted"
    : result.code === "PHOTO_VALIDATION_UNAVAILABLE"
      ? "photo_suitability_unavailable"
      : "photo_suitability_rejected";
  await prisma.analyticsEvent.create({
    data: {
      name: eventName,
      locale: access.analysis.locale,
      sessionId: access.session.id,
      userId: access.session.userId,
      analysisId: access.analysis.id,
      properties: JSON.parse(JSON.stringify({
        code: result.ok ? "SUITABLE" : result.code,
        confidence: result.confidence,
        retryable: result.ok ? false : result.retryable,
        model: result.model
      }))
    }
  });
}

async function trackAudioSuitabilityResult(
  access: PhotoSuitabilityAccess,
  result: AudioSuitabilityResult
) {
  if (result.cached) return;
  const eventName = result.ok
    ? "audio_suitability_accepted"
    : result.code === "AUDIO_VALIDATION_UNAVAILABLE"
      ? "audio_suitability_unavailable"
      : "audio_suitability_rejected";
  await prisma.analyticsEvent.create({
    data: {
      name: eventName,
      locale: access.analysis.locale,
      sessionId: access.session.id,
      userId: access.session.userId,
      analysisId: access.analysis.id,
      properties: JSON.parse(JSON.stringify({
        code: result.ok ? "SUITABLE" : result.code,
        retryable: result.ok ? false : result.retryable,
        wordCount: result.ok ? result.wordCount : undefined
      }))
    }
  });
}

async function trackMediaConsent(
  access: PhotoSuitabilityAccess,
  mediaType: "audio" | "face",
  consentedAt: Date
) {
  await prisma.analyticsEvent.create({
    data: {
      name: `${mediaType}_media_consent_recorded`,
      locale: access.analysis.locale,
      sessionId: access.session.id,
      userId: access.session.userId,
      analysisId: access.analysis.id,
      properties: {
        consentedAt: consentedAt.toISOString(),
        legalRevision: "2026-07-29",
        privacyPolicyPath: "/privacy",
        publicOfferPath: "/offer"
      }
    }
  });
}

function buildAccessUrl(path: string, session: { id: string; guestToken: string }) {
  const url = new URL(path, env.APP_ORIGIN);
  url.searchParams.set("x-session-id", session.id);
  url.searchParams.set("x-guest-token", session.guestToken);
  return url.toString();
}

async function buildReportGenerationMeta(analysisId: string, language: string) {
  const [reports, fallbackEvent] = await Promise.all([
    prisma.report.findMany({
      where: { analysisId, language },
      select: { tier: true, model: true, promptVersion: true, createdAt: true }
    }),
    prisma.analyticsEvent.findFirst({
      where: { analysisId, name: "analysis_report_fallback_used" },
      orderBy: { createdAt: "desc" },
      select: { properties: true, createdAt: true }
    })
  ]);

  const byTier = Object.fromEntries(reports.map((report) => [
    report.tier.toLowerCase(),
    {
      model: report.model ?? null,
      promptVersion: report.promptVersion,
      generatedBy: report.model === "fallback" ? "fallback" : report.model ? "llm" : "unknown",
      createdAt: report.createdAt.toISOString()
    }
  ]));
  const usedFallback = reports.some((report) => report.model === "fallback") || Boolean(fallbackEvent);
  const fallbackReason = readFallbackReason(fallbackEvent?.properties);

  return {
    ...byTier,
    usedFallback,
    ...(fallbackReason ? { fallbackReason } : {}),
    ...(fallbackEvent?.createdAt ? { fallbackAt: fallbackEvent.createdAt.toISOString() } : {})
  };
}

function readFallbackReason(properties: unknown) {
  if (!properties || typeof properties !== "object" || Array.isArray(properties)) return null;
  const reason = (properties as { reason?: unknown }).reason;
  return typeof reason === "string" && reason.trim() ? reason.trim().slice(0, 500) : null;
}
