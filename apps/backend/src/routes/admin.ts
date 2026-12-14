import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ALMA_JOB_PILOT_SETTING, normalizePilotReferralCode, REPORT_FORMAT_MODES, REPORT_FORMAT_SETTING, validateSiteContent } from "@levelup/contracts";
import { env } from "../env.js";
import { createAdminSessionToken, requireAdmin, verifyAdminPassword, writeAdminAudit } from "../lib/auth.js";
import { prisma } from "../lib/prisma.js";
import { STARTER_BUNDLE_KEY, starterBundleSchema } from "../services/starterBundle.js";
import { validatePhotoBuffer } from "../services/imageValidation.js";
import { createImageUploadKey, writeUploadBuffer } from "../services/media.js";
import { HABIT_ASSISTANT_AVATAR_URL_KEY } from "../services/pricing.js";
import { defaultReportPromptTemplates, resolveActivePrompt } from "../services/reportPrompts.js";
import { calculateGiftedTrialEnd, calculateTrialDaysLeft } from "../services/adminUsers.js";
import { getAdminBusinessReport } from "../services/adminReports.js";
import { getAdminTrafficReport } from "../services/webTraffic.js";
import { createDemoAccessCode, listDemoAccessCodes, setDemoAccessCodeActive } from "../services/demoAccess.js";
import { CLASSIC_DIAGNOSTIC_MODEL_SETTING, classicDiagnosticModelSettingSchema } from "../services/reportModel.js";

const jsonValueSchema: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema)
  ])
);

const settingSchema = z.object({
  value: jsonValueSchema,
  expectedUpdatedAt: z.string().datetime().nullable().optional()
});

const loginSchema = z.object({
  password: z.string().min(1).max(300)
});

const flagSchema = z.object({
  enabled: z.boolean(),
  payload: jsonValueSchema.optional()
});

const promptSchema = z.object({
  key: z.string().min(1).max(120),
  locale: z.string().min(2).max(12).default("ru"),
  version: z.coerce.number().int().positive().default(1),
  status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]).default("DRAFT"),
  title: z.string().min(1).max(200),
  content: z.string().min(1)
});

const promoCodeSchema = z.object({
  code: z.string().trim().min(2).max(64),
  description: z.string().trim().max(300).optional().nullable(),
  discountType: z.enum(["PERCENT", "FIXED_AMOUNT"]),
  percentOff: z.coerce.number().int().min(1).max(100).optional().nullable(),
  amountOff: z.coerce.number().int().positive().optional().nullable(),
  currency: z.string().trim().min(3).max(3).optional().nullable(),
  active: z.boolean().default(true),
  maxRedemptions: z.coerce.number().int().positive().optional().nullable(),
  startsAt: z.string().datetime().optional().nullable(),
  expiresAt: z.string().datetime().optional().nullable()
});

const demoAccessCodeSchema = z.object({
  label: z.string().trim().min(2).max(120),
  expiresInDays: z.coerce.number().int().min(1).max(365).optional().nullable(),
  maxSessions: z.coerce.number().int().min(1).max(10_000).optional().nullable()
});

const adminUsersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
  q: z.string().trim().max(200).optional()
});

const adminReportQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(3650).default(30)
});

const giftDaysSchema = z.object({
  days: z.coerce.number().int().min(1).max(3650),
  programId: z.string().trim().min(1).optional(),
  note: z.string().trim().max(300).optional()
});

function normalizePromoCode(code: string) {
  return code.trim().toUpperCase();
}

function toPromoData(input: z.infer<typeof promoCodeSchema>) {
  if (input.discountType === "PERCENT" && !input.percentOff) {
    throw new Error("percentOff is required for percent promo codes");
  }
  if (input.discountType === "FIXED_AMOUNT" && !input.amountOff) {
    throw new Error("amountOff is required for fixed amount promo codes");
  }

  return {
    code: normalizePromoCode(input.code),
    description: input.description || null,
    discountType: input.discountType,
    percentOff: input.discountType === "PERCENT" ? input.percentOff : null,
    amountOff: input.discountType === "FIXED_AMOUNT" ? input.amountOff : null,
    currency: input.discountType === "FIXED_AMOUNT" ? (input.currency ?? "usd").toLowerCase() : input.currency?.toLowerCase() ?? null,
    active: input.active,
    maxRedemptions: input.maxRedemptions ?? null,
    startsAt: input.startsAt ? new Date(input.startsAt) : null,
    expiresAt: input.expiresAt ? new Date(input.expiresAt) : null
  };
}

function serializeAdminUser(user: any) {
  const now = new Date();
  const paymentsSucceeded = user.payments.filter((payment: any) => payment.status === "SUCCEEDED");
  const analysesDone = user.analyses.filter((analysis: any) => analysis.status === "DONE");
  const habitPrograms = user.habitPrograms.map((program: any) => {
    const xp = program.rewards.reduce((sum: number, reward: any) => sum + reward.xp, 0);
    const latestMetric = program.dailyMetrics[0] ?? null;
    return {
      id: program.id,
      title: program.title,
      status: program.status,
      subscriptionStatus: program.subscriptionStatus,
      trialStartedAt: program.trialStartedAt?.toISOString() ?? null,
      trialEndsAt: program.trialEndsAt?.toISOString() ?? null,
      trialDaysLeft: calculateTrialDaysLeft(program.trialEndsAt, now),
      subscriptionCurrentPeriodEnd: program.subscriptionCurrentPeriodEnd?.toISOString() ?? null,
      currentCycle: program.currentCycle,
      currentWeek: program.currentWeek,
      xp,
      checkinsDone: program.checkins.length,
      insightsCount: program.insights.length,
      latestMetric: latestMetric ? {
        date: latestMetric.date.toISOString().slice(0, 10),
        energy: latestMetric.energy,
        clarity: latestMetric.clarity,
        stability: latestMetric.stability
      } : null,
      telegramEnabled: Boolean(program.notificationPreference?.telegramEnabled),
      createdAt: program.createdAt.toISOString(),
      updatedAt: program.updatedAt.toISOString()
    };
  });
  const habitXp = habitPrograms.reduce((sum: number, program: any) => sum + program.xp, 0);

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    status: user.status,
    locale: user.locale,
    avatarUrl: user.avatarUrl,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    stats: {
      sessionsCount: user.sessions.length,
      analysesTotal: user.analyses.length,
      analysesDone: analysesDone.length,
      paymentsSucceeded: paymentsSucceeded.length,
      revenueSucceeded: paymentsSucceeded.reduce((sum: number, payment: any) => sum + payment.amount, 0),
      habitProgramsTotal: habitPrograms.length,
      habitProgramsActive: habitPrograms.filter((program: any) => program.status === "ACTIVE").length,
      habitXp,
      habitCheckins: habitPrograms.reduce((sum: number, program: any) => sum + program.checkinsDone, 0),
      habitInsights: habitPrograms.reduce((sum: number, program: any) => sum + program.insightsCount, 0),
      telegramAccounts: user.telegramAccounts.length,
      lastEventAt: user.events[0]?.createdAt?.toISOString() ?? null
    },
    habitPrograms,
    recentAnalyses: user.analyses.slice(0, 5).map((analysis: any) => ({
      id: analysis.id,
      status: analysis.status,
      createdAt: analysis.createdAt.toISOString(),
      completedAt: analysis.completedAt?.toISOString() ?? null
    })),
    recentEvents: user.events.map((event: any) => ({
      id: event.id,
      name: event.name,
      createdAt: event.createdAt.toISOString()
    })),
    telegramAccounts: user.telegramAccounts.map((account: any) => ({
      id: account.id,
      username: account.username,
      firstName: account.firstName,
      lastName: account.lastName,
      status: account.status,
      linkedAt: account.linkedAt.toISOString(),
      lastSeenAt: account.lastSeenAt.toISOString()
    }))
  };
}

export async function adminRoutes(app: FastifyInstance) {
  app.post("/api/admin/login", async (request, reply) => {
    const body = loginSchema.parse(request.body ?? {});
    if (!env.ADMIN_PASSWORD_HASH) {
      return reply.code(501).send({ error: "Admin password is not configured" });
    }
    if (!verifyAdminPassword(body.password, env.ADMIN_PASSWORD_HASH)) {
      return reply.code(401).send({ error: "Invalid password" });
    }
    const adminSession = await createAdminSessionToken();
    await writeAdminAudit("admin.login", "AdminSession");
    return { adminSession, expiresInSeconds: 12 * 60 * 60 };
  });

  app.addHook("preHandler", async (request, reply) => {
    if (request.method === "POST" && request.url.split("?")[0] === "/api/admin/login") {
      return;
    }

    const admin = await requireAdmin(request, reply);
    if (!admin) return reply;
  });

  app.get("/api/admin/stats", async () => {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [
      analysesTotal,
      analysesByStatus,
      paymentsSucceeded,
      revenue,
      eventsLast24h,
      failedAnalyses,
      habitProgramsTotal,
      habitProgramsActive,
      habitXp,
      habitCheckinsTotal,
      habitInsightsTotal
    ] = await Promise.all([
      prisma.analysis.count(),
      prisma.analysis.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.payment.count({ where: { status: "SUCCEEDED" } }),
      prisma.payment.aggregate({ where: { status: "SUCCEEDED" }, _sum: { amount: true } }),
      prisma.analyticsEvent.count({ where: { createdAt: { gte: since } } }),
      prisma.analysis.count({ where: { status: "FAILED" } }),
      prisma.habitProgram.count(),
      prisma.habitProgram.count({ where: { status: "ACTIVE" } }),
      prisma.habitRewardEvent.aggregate({ _sum: { xp: true } }),
      prisma.habitCheckin.count({ where: { completed: true } }),
      prisma.habitInsight.count()
    ]);

    return {
      analysesTotal,
      analysesByStatus: analysesByStatus.map((item) => ({ status: item.status, count: item._count._all })),
      paymentsSucceeded,
      revenueSucceeded: revenue._sum.amount ?? 0,
      eventsLast24h,
      failedAnalyses,
      habitProgramsTotal,
      habitProgramsActive,
      habitXpTotal: habitXp._sum.xp ?? 0,
      habitCheckinsTotal,
      habitInsightsTotal
    };
  });

  app.get("/api/admin/reports/business", async (request) => {
    const query = adminReportQuerySchema.parse(request.query);
    return getAdminBusinessReport(query.days);
  });

  app.get("/api/admin/reports/traffic", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const query = z.object({ days: z.coerce.number().int().min(1).max(180).default(30) }).safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: "Invalid reporting period" });
    return getAdminTrafficReport(query.data.days);
  });

  app.get("/api/admin/analyses", async (request) => {
    const query = z.object({
      limit: z.coerce.number().int().min(1).max(100).default(25),
      status: z.enum(["PENDING", "QUEUED", "PROCESSING", "DONE", "FAILED"]).optional()
    }).parse(request.query);

    return prisma.analysis.findMany({
      where: query.status ? { status: query.status } : undefined,
      orderBy: { createdAt: "desc" },
      take: query.limit,
      include: {
        payment: true,
        mediaAssets: true,
        jobEvents: { orderBy: { createdAt: "desc" }, take: 5 }
      }
    });
  });

  app.get("/api/admin/users", async (request) => {
    const query = adminUsersQuerySchema.parse(request.query);
    const search = query.q?.trim();
    const where = search
      ? {
          OR: [
            { id: search },
            { email: { contains: search, mode: "insensitive" as const } },
            { name: { contains: search, mode: "insensitive" as const } }
          ]
        }
      : undefined;

    const users = await prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: query.offset,
      take: query.limit,
      include: {
        sessions: {
          select: { id: true }
        },
        analyses: {
          orderBy: { createdAt: "desc" },
          select: { id: true, status: true, createdAt: true, completedAt: true }
        },
        payments: {
          select: { id: true, status: true, amount: true, currency: true, paidAt: true }
        },
        events: {
          orderBy: { createdAt: "desc" },
          take: 10,
          select: { id: true, name: true, createdAt: true }
        },
        telegramAccounts: {
          orderBy: { updatedAt: "desc" },
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            status: true,
            linkedAt: true,
            lastSeenAt: true
          }
        },
        habitPrograms: {
          orderBy: { createdAt: "desc" },
          include: {
            rewards: { select: { xp: true } },
            checkins: { where: { completed: true }, select: { id: true } },
            insights: { select: { id: true } },
            dailyMetrics: {
              orderBy: { date: "desc" },
              take: 1,
              select: { date: true, energy: true, clarity: true, stability: true }
            },
            notificationPreference: {
              select: { telegramEnabled: true }
            }
          }
        }
      }
    });

    return users.map(serializeAdminUser);
  });

  app.post("/api/admin/users/:id/gift-days", async (request, reply) => {
    const params = z.object({ id: z.string().min(1) }).parse(request.params);
    const body = giftDaysSchema.parse(request.body ?? {});
    const user = await prisma.user.findUnique({
      where: { id: params.id },
      select: { id: true, email: true }
    });
    if (!user) return reply.code(404).send({ error: "User not found" });

    const program = body.programId
      ? await prisma.habitProgram.findFirst({ where: { id: body.programId, userId: user.id } })
      : await prisma.habitProgram.findFirst({
          where: { userId: user.id },
          orderBy: [{ status: "asc" }, { createdAt: "desc" }]
        });
    if (!program) return reply.code(404).send({ error: "User has no habit program" });

    const now = new Date();
    const trialEndsAt = calculateGiftedTrialEnd({
      now,
      currentTrialEndsAt: program.trialEndsAt,
      days: body.days
    });
    const subscriptionStatus = program.subscriptionStatus === "ACTIVE" ? "ACTIVE" : "TRIAL";
    const updated = await prisma.habitProgram.update({
      where: { id: program.id },
      data: {
        trialStartedAt: program.trialStartedAt ?? now,
        trialEndsAt,
        subscriptionStatus,
        ...(subscriptionStatus === "TRIAL" ? { subscriptionCancelAtPeriodEnd: false } : {})
      }
    });
    const payload = {
      userId: user.id,
      email: user.email,
      programId: updated.id,
      days: body.days,
      note: body.note ?? null,
      previousTrialEndsAt: program.trialEndsAt?.toISOString() ?? null,
      newTrialEndsAt: updated.trialEndsAt?.toISOString() ?? null
    };
    await prisma.analyticsEvent.create({
      data: {
        name: "admin_gift_days_granted",
        locale: "ru",
        userId: user.id,
        properties: payload
      }
    });
    await writeAdminAudit("user.gift_days", "HabitProgram", updated.id, payload);

    return {
      ok: true,
      userId: user.id,
      programId: updated.id,
      days: body.days,
      subscriptionStatus: updated.subscriptionStatus,
      trialEndsAt: updated.trialEndsAt?.toISOString() ?? null,
      trialDaysLeft: calculateTrialDaysLeft(updated.trialEndsAt)
    };
  });

  app.get("/api/admin/settings", async () => {
    return prisma.appSetting.findMany({ orderBy: { key: "asc" } });
  });

  app.put("/api/admin/settings/:key", async (request, reply) => {
    const params = z.object({ key: z.string().min(1).max(120) }).parse(request.params);
    const body = settingSchema.parse(request.body);
    if (params.key === REPORT_FORMAT_SETTING && !z.enum(REPORT_FORMAT_MODES).safeParse(body.value).success) {
      return reply.code(400).send({ error: "Invalid report format mode" });
    }
    if (params.key === CLASSIC_DIAGNOSTIC_MODEL_SETTING && !classicDiagnosticModelSettingSchema.safeParse(body.value).success) {
      return reply.code(400).send({ error: "Invalid classic diagnostic model setting" });
    }
    if (params.key === ALMA_JOB_PILOT_SETTING && body.value !== "" && !normalizePilotReferralCode(body.value)) {
      return reply.code(400).send({ error: "Invalid referral code for the report pilot" });
    }
    if (params.key === STARTER_BUNDLE_KEY && !starterBundleSchema.safeParse(body.value).success) {
      return reply.code(400).send({ error: "Invalid starter bundle configuration" });
    }
    if (/^site_texts_(ru|en)$/.test(params.key)) {
      const issue = validateSiteContent(body.value);
      if (issue) return reply.code(400).send({ error: issue });
      try {
        const setting = await prisma.$transaction(async tx => {
          const previous = await tx.appSetting.findUnique({ where: { key: params.key } });
          if (body.expectedUpdatedAt !== undefined && (previous?.updatedAt.toISOString() ?? null) !== body.expectedUpdatedAt) throw new Error("CONTENT_CONFLICT");
          if (previous) {
            const key = params.key.replace("site_texts_", "site_texts_previous_");
            await tx.appSetting.upsert({ where: { key }, update: { value: previous.value as any }, create: { key, value: previous.value as any } });
          }
          return tx.appSetting.upsert({ where: { key: params.key }, update: { value: body.value as any }, create: { key: params.key, value: body.value as any } });
        }, { isolationLevel: "Serializable" });
        await writeAdminAudit("content.publish", "AppSetting", params.key, { locale: params.key.slice(-2) });
        return setting;
      } catch (error) {
        if ((error as Error).message === "CONTENT_CONFLICT" || ["P2034", "P2002"].includes((error as { code?: string }).code ?? "")) return reply.code(409).send({ error: "Контент уже изменён. Обновите страницу перед публикацией." });
        throw error;
      }
    }
    if (params.key === "traffic_analytics_enabled" && typeof body.value !== "boolean") return reply.code(400).send({ error: "Expected a boolean setting" });
    const setting = await prisma.appSetting.upsert({
      where: { key: params.key },
      update: { value: body.value as any },
      create: { key: params.key, value: body.value as any }
    });
    await writeAdminAudit("setting.upsert", "AppSetting", params.key, body);
    return setting;
  });

  app.post("/api/admin/assets/assistant-avatar", async (request, reply) => {
    const body = request.body instanceof Buffer ? request.body : Buffer.from([]);
    if (body.length > 4 * 1024 * 1024) return reply.code(413).send({ error: "Avatar image is too large" });
    const validation = validatePhotoBuffer(body);
    if (!validation.ok) return reply.code(400).send({ error: validation.reason });

    const key = createImageUploadKey("avatar", validation.format);
    const mimeType = `image/${validation.format === "jpeg" ? "jpeg" : validation.format}`;
    await writeUploadBuffer(key, body, mimeType);
    const url = `${env.PUBLIC_API_URL}/api/habits/avatar/${encodeURIComponent(key)}`;
    const setting = await prisma.appSetting.upsert({
      where: { key: HABIT_ASSISTANT_AVATAR_URL_KEY },
      update: { value: url },
      create: { key: HABIT_ASSISTANT_AVATAR_URL_KEY, value: url }
    });
    await writeAdminAudit("asset.assistant_avatar.upload", "AppSetting", HABIT_ASSISTANT_AVATAR_URL_KEY, { url });
    return { ok: true, url, setting };
  });

  app.get("/api/admin/feature-flags", async () => {
    return prisma.featureFlag.findMany({ orderBy: { key: "asc" } });
  });

  app.put("/api/admin/feature-flags/:key", async (request) => {
    const params = z.object({ key: z.string().min(1).max(120) }).parse(request.params);
    const body = flagSchema.parse(request.body);
    const flag = await prisma.featureFlag.upsert({
      where: { key: params.key },
      update: { enabled: body.enabled, payload: body.payload as any },
      create: { key: params.key, enabled: body.enabled, payload: body.payload as any }
    });
    await writeAdminAudit("feature_flag.upsert", "FeatureFlag", params.key, body);
    return flag;
  });

  app.get("/api/admin/prompts", async () => {
    return prisma.promptTemplate.findMany({
      orderBy: [{ key: "asc" }, { locale: "asc" }, { version: "desc" }]
    });
  });

  app.get("/api/admin/prompts/defaults", async () => defaultReportPromptTemplates);

  app.get("/api/admin/prompts/effective", async () => {
    const identities = [...new Map(defaultReportPromptTemplates.map((prompt) => [
      `${prompt.key}|${prompt.locale}`,
      { key: prompt.key, locale: prompt.locale }
    ])).values()];
    return Promise.all(identities.map(({ key, locale }) => resolveActivePrompt(key, locale)));
  });

  app.post("/api/admin/prompts", async (request) => {
    const body = promptSchema.parse(request.body);
    const normalized = {
      ...body,
      key: body.key.trim(),
      locale: body.locale.trim().toLowerCase(),
      title: body.title.trim()
    };
    const publishedAt = normalized.status === "ACTIVE" ? new Date() : undefined;
    const prompt = await prisma.$transaction(async (tx) => {
      if (normalized.status === "ACTIVE") {
        await tx.promptTemplate.updateMany({
          where: {
            key: normalized.key,
            locale: normalized.locale,
            status: "ACTIVE",
            NOT: { version: normalized.version }
          },
          data: { status: "ARCHIVED" }
        });
      }

      return tx.promptTemplate.upsert({
        where: { key_locale_version: { key: normalized.key, locale: normalized.locale, version: normalized.version } },
        update: {
          status: normalized.status,
          title: normalized.title,
          content: normalized.content,
          publishedAt
        },
        create: {
          key: normalized.key,
          locale: normalized.locale,
          version: normalized.version,
          status: normalized.status,
          title: normalized.title,
          content: normalized.content,
          publishedAt
        }
      });
    });
    await writeAdminAudit("prompt.upsert", "PromptTemplate", prompt.id, normalized);
    return prompt;
  });

  app.get("/api/admin/promo-codes", async () => {
    return prisma.promoCode.findMany({
      orderBy: [{ active: "desc" }, { updatedAt: "desc" }]
    });
  });

  app.get("/api/admin/demo-access-codes", async () => {
    return listDemoAccessCodes();
  });

  app.post("/api/admin/demo-access-codes", async (request) => {
    const body = demoAccessCodeSchema.parse(request.body ?? {});
    const expiresAt = body.expiresInDays
      ? new Date(Date.now() + body.expiresInDays * 24 * 60 * 60 * 1000)
      : null;
    const created = await createDemoAccessCode({
      label: body.label,
      expiresAt,
      maxSessions: body.maxSessions ?? null
    });
    await writeAdminAudit("demo_access.create", "DemoAccessCode", created.accessCode.id, {
      label: created.accessCode.label,
      expiresAt: created.accessCode.expiresAt,
      maxSessions: created.accessCode.maxSessions
    });
    return created;
  });

  app.put("/api/admin/demo-access-codes/:id/active", async (request) => {
    const params = z.object({ id: z.string().min(1) }).parse(request.params);
    const body = z.object({ active: z.boolean() }).parse(request.body ?? {});
    const accessCode = await setDemoAccessCodeActive(params.id, body.active);
    await writeAdminAudit(body.active ? "demo_access.activate" : "demo_access.deactivate", "DemoAccessCode", accessCode.id);
    return accessCode;
  });

  app.post("/api/admin/promo-codes", async (request, reply) => {
    let data: ReturnType<typeof toPromoData>;
    try {
      data = toPromoData(promoCodeSchema.parse(request.body));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid promo code";
      return reply.code(400).send({ error: message });
    }

    const promo = await prisma.promoCode.upsert({
      where: { code: data.code },
      update: data,
      create: data
    });
    await writeAdminAudit("promo_code.upsert", "PromoCode", promo.id, data);
    return promo;
  });

  app.put("/api/admin/promo-codes/:id/active", async (request) => {
    const params = z.object({ id: z.string() }).parse(request.params);
    const body = z.object({ active: z.boolean() }).parse(request.body);
    const promo = await prisma.promoCode.update({
      where: { id: params.id },
      data: { active: body.active }
    });
    await writeAdminAudit(body.active ? "promo_code.activate" : "promo_code.deactivate", "PromoCode", promo.id, body);
    return promo;
  });

  app.get("/api/admin/audit-log", async () => {
    return prisma.adminAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
  });
}
