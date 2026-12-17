import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { premiumReportQueue } from "../lib/queue.js";

type PremiumAttempt = { analysisId: string; revision: number };

export const DEFERRED_PREMIUM_REPORTS_SETTING = "deferred_premium_reports_enabled";

export async function deferredPremiumEnabled() {
  const setting = await prisma.appSetting.findUnique({ where: { key: DEFERRED_PREMIUM_REPORTS_SETTING }, select: { value: true } });
  return setting?.value === true;
}

export function eligiblePremiumAttempt({ analysisId, revision }: PremiumAttempt): Prisma.AnalysisWhereInput {
  return {
    id: analysisId,
    status: "DONE",
    premiumReportRevision: revision,
    reportFull: { equals: Prisma.AnyNull },
    payment: { is: { status: "SUCCEEDED" } }
  };
}

export async function resetFailedPremiumReport(analysisId: string, revision: number) {
  return prisma.analysis.updateMany({
    where: { ...eligiblePremiumAttempt({ analysisId, revision }), premiumReportStatus: "FAILED" },
    data: { premiumReportStatus: "PENDING", premiumReportRevision: { increment: 1 } }
  });
}

export async function failPremiumAttempt(attempt: PremiumAttempt) {
  await prisma.analysis.updateMany({
    where: { ...eligiblePremiumAttempt(attempt), premiumReportStatus: { in: ["PENDING", "PROCESSING"] } },
    data: { premiumReportStatus: "FAILED" }
  });
}

export async function enqueuePaidPremiumReports() {
  const rows = await prisma.analysis.findMany({
    where: {
      status: "DONE",
      reportFull: { equals: Prisma.AnyNull },
      payment: { is: { status: "SUCCEEDED" } },
      OR: [
        { premiumReportStatus: "PENDING" },
        { premiumReportStatus: "PROCESSING", updatedAt: { lt: new Date(Date.now() - 15 * 60_000) } }
      ]
    },
    orderBy: { updatedAt: "asc" },
    select: { id: true, premiumReportRevision: true },
    take: 30
  });
  for (const row of rows) {
    const attempt = { analysisId: row.id, revision: row.premiumReportRevision };
    const jobId = `premium-${attempt.analysisId}-${attempt.revision}`;
    const job = await premiumReportQueue.getJob(jobId);
    if (!job) {
      await premiumReportQueue.add("generate-premium-report", attempt, { jobId });
    } else if (await job.isFailed()) {
      await failPremiumAttempt(attempt);
    }
  }
}
