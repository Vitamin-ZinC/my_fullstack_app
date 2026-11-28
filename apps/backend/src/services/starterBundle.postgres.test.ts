import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";

test("PostgreSQL bundle credits: concurrent claims, ownership, expiry and refund preserve diagnostics", { skip: process.env.STARTER_BUNDLE_POSTGRES_TEST !== "true" }, async () => {
  if (!process.env.DATABASE_URL?.includes("orken_bundle_test")) throw new Error("Use an isolated orken_bundle_test database");
  const { prisma } = await import("../lib/prisma.js");
  const { claimStarterReport, getStarterBundleAccess } = await import("./starterBundle.js");
  const id = randomUUID();
  const user = await prisma.user.create({ data: { email: `bundle-${id}@example.invalid` } });
  const session = await prisma.session.create({ data: { userId: user.id, guestToken: id, expiresAt: new Date(Date.now() + 86400000) } });
  const analyses = await Promise.all([0, 1, 2].map(() => prisma.analysis.create({ data: { userId: user.id, sessionId: session.id, status: "DONE", reportFull: { preserved: true } } })));
  try {
    const bundle = await prisma.payment.create({ data: { analysisId: analyses[0].id, userId: user.id, productCode: "STARTER", amount: 1200, currency: "eur", status: "SUCCEEDED", bundleNavigatorMonths: 3, bundleRepeatCredits: 1, bundleAccessEndsAt: new Date(Date.now() + 86400000) } });
    assert.equal((await getStarterBundleAccess(user.id)).remainingDiagnostics, 1);
    await assert.rejects(claimStarterReport("another-user", analyses[1].id));
    const results = await Promise.allSettled(analyses.slice(1).map(analysis => claimStarterReport(user.id, analysis.id)));
    assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
    assert.equal((await prisma.payment.findUniqueOrThrow({ where: { id: bundle.id } })).bundleRepeatUsed, 1);
    const credit = await prisma.payment.findFirstOrThrow({ where: { sourceBundlePaymentId: bundle.id } });
    assert.deepEqual(await claimStarterReport(user.id, credit.analysisId), { claimed: false });
    assert.equal(await prisma.payment.count({ where: { sourceBundlePaymentId: bundle.id } }), 1);
    await prisma.payment.update({ where: { id: bundle.id }, data: { status: "REFUNDED" } });
    assert.equal((await getStarterBundleAccess(user.id)).accessEndsAt, null);
    await prisma.payment.update({ where: { id: bundle.id }, data: { status: "SUCCEEDED", bundleAccessEndsAt: new Date(0) } });
    assert.equal((await getStarterBundleAccess(user.id)).remainingDiagnostics, 0);
    assert.deepEqual((await prisma.analysis.findUniqueOrThrow({ where: { id: analyses[0].id } })).reportFull, { preserved: true });
  } finally {
    await prisma.payment.deleteMany({ where: { userId: user.id, productCode: "BUNDLE_CREDIT" } });
    await prisma.payment.deleteMany({ where: { userId: user.id } });
    await prisma.analysis.deleteMany({ where: { userId: user.id } });
    await prisma.session.delete({ where: { id: session.id } });
    await prisma.user.delete({ where: { id: user.id } });
    await prisma.$disconnect();
  }
});
