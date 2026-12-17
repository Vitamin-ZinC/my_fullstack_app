import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";

test("Paid premium jobs: entitlement, retry revision, deduplication and legacy reports", {
  skip: process.env.DEFERRED_PREMIUM_INTEGRATION_TEST !== "true"
}, async () => {
  if (!process.env.DATABASE_URL?.includes("/orken_deferred_test") || !process.env.REDIS_URL?.endsWith("/12")) {
    throw new Error("Use an isolated orken_deferred_test database and Redis database 12");
  }
  const { prisma } = await import("../lib/prisma.js");
  const { premiumReportQueue, redis } = await import("../lib/queue.js");
  const { enqueuePaidPremiumReports, failPremiumAttempt, resetFailedPremiumReport } = await import("./premiumReportQueue.js");
  const { default: Fastify } = await import("fastify");
  const { analysisRoutes } = await import("../routes/analyses.js");
  const app = Fastify();
  await app.register(analysisRoutes);
  const key = randomUUID();
  const session = await prisma.session.create({ data: { guestToken: key, expiresAt: new Date(Date.now() + 3600000) } });
  const headers = { "x-session-id": session.id, "x-guest-token": session.guestToken };
  const rows: { id: string; kind: string }[] = [];
  try {
    for (const kind of ["unpaid", "order", "promo", "bundle", "legacy", "queued-free"] as const) {
      const { id } = await prisma.analysis.create({
        data: {
          sessionId: session.id,
          status: kind === "queued-free" ? "QUEUED" : "DONE",
          ...(kind === "legacy" ? { reportFull: { preserved: true } } : { premiumReportStatus: "PENDING" })
        }
      });
      rows.push({ id, kind });
      await prisma.payment.create({ data: {
        analysisId: id, status: kind === "unpaid" ? "PENDING" : "SUCCEEDED",
        amount: kind === "order" ? 500 : 0, productCode: kind === "bundle" ? "BUNDLE_CREDIT" : "REPORT"
      } });
    }
    await Promise.all([enqueuePaidPremiumReports(), enqueuePaidPremiumReports()]);
    for (const row of rows) {
      const queued = ["order", "promo", "bundle"].includes(row.kind);
      assert.equal(Boolean(await premiumReportQueue.getJob(`premium-${row.id}-0`)), queued, row.kind);
    }
    const paid = rows.find(row => row.kind === "order")!;
    const unpaid = rows.find(row => row.kind === "unpaid")!;
    const fullUrl = `/api/analyses/${paid.id}/report/full`;
    assert.equal((await app.inject({ url: fullUrl, headers })).json().code, "PREMIUM_REPORT_PENDING");
    const unpaidRetry = await app.inject({ method: "POST", url: `/api/analyses/${unpaid.id}/report/full/retry`, headers });
    assert.equal(unpaidRetry.statusCode, 402);
    const unknownRetry = await app.inject({ method: "POST", url: "/api/analyses/unknown/report/full/retry", headers });
    assert.equal(unknownRetry.statusCode, 404);
    await failPremiumAttempt({ analysisId: paid.id, revision: 0 });
    assert.equal((await app.inject({ url: fullUrl, headers })).json().code, "PREMIUM_REPORT_FAILED");
    const retry = await app.inject({ method: "POST", url: fullUrl + "/retry", headers });
    assert.equal(retry.statusCode, 200);
    assert.equal((await resetFailedPremiumReport(paid.id, 0)).count, 0);
    await enqueuePaidPremiumReports();
    assert.ok(await premiumReportQueue.getJob(`premium-${paid.id}-1`));
    await failPremiumAttempt({ analysisId: paid.id, revision: 0 });
    const stored = await prisma.analysis.findUniqueOrThrow({ where: { id: paid.id }, include: { payment: true } });
    assert.equal(stored.premiumReportStatus, "PENDING");
    assert.equal(stored.premiumReportRevision, 1);
    assert.equal(stored.payment?.amount, 500);
    assert.equal(stored.payment?.status, "SUCCEEDED");
    const legacy = rows.find(row => row.kind === "legacy")!;
    assert.deepEqual((await prisma.analysis.findUniqueOrThrow({ where: { id: legacy.id } })).reportFull, { preserved: true });
  } finally {
    await app.close();
    for (const { id } of rows) {
      await (await premiumReportQueue.getJob(`premium-${id}-0`))?.remove();
      await (await premiumReportQueue.getJob(`premium-${id}-1`))?.remove();
    }
    await prisma.payment.deleteMany({ where: { analysisId: { in: rows.map(row => row.id) } } });
    await prisma.analysis.deleteMany({ where: { sessionId: session.id } });
    await prisma.session.delete({ where: { id: session.id } });
    await premiumReportQueue.close();
    redis.disconnect();
    await prisma.$disconnect();
  }
});
