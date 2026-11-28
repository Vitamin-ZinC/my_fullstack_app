import assert from "node:assert/strict";
import test from "node:test";
process.env.DATABASE_URL ??= "postgresql://test:test@127.0.0.1:1/orken_tests";
const { prisma } = await import("../lib/prisma.js");
const { addCalendarMonths, activateStarterBundle, claimStarterReport, getStarterBundleAccess, starterBundleSchema } = await import("./starterBundle.js");
const { resolveHabitAccessForUser } = await import("./coachPlatform.js");
function stub(t: any, object: any, method: string, fn: any) { const original = object[method]; object[method] = fn; t.after(() => { object[method] = original; }); }

test("bundle dates use calendar months, clamp month ends and retain time", () => {
  assert.equal(addCalendarMonths(new Date("2026-11-30T12:34:56.000Z"), 3).toISOString(), "2027-02-28T12:34:56.000Z");
  assert.equal(addCalendarMonths(new Date("2027-11-30T12:34:56.000Z"), 3).toISOString(), "2028-02-29T12:34:56.000Z");
  assert.equal(addCalendarMonths(new Date("2026-12-15T00:00:00Z"), 3).toISOString(), "2027-03-15T00:00:00.000Z");
});

test("admin bundle configuration rejects unknown fields, fractional money and unsafe entitlements", () => {
  const good = { enabled: true, nameRu: "ORKEN", nameEn: "ORKEN", amountEur: 1200, amountRub: 100000, navigatorMonths: 3, repeatDiagnostics: 1 };
  assert.ok(starterBundleSchema.safeParse(good).success);
  for (const invalid of [{ ...good, amountEur: 1.5 }, { ...good, navigatorMonths: 0 }, { ...good, repeatDiagnostics: -1 }, { ...good, includePhotos: true }]) assert.equal(starterBundleSchema.safeParse(invalid).success, false);
});

test("bundle activation uses the purchased snapshot, not mutable admin prices or composition", async () => {
  let data: any;
  await activateStarterBundle({ payment: { update: async (args: any) => { data = args; } } } as any,
    { id: "bundle", bundleNavigatorMonths: 3 }, new Date("2026-11-30T12:00:00Z"));
  assert.equal(data.data.bundleAccessEndsAt.toISOString(), "2027-02-28T12:00:00.000Z");
  assert.deepEqual(Object.keys(data.data), ["bundleAccessEndsAt"]);
});

test("prepaid access does not mutate the habit program, XP, trial or Stripe subscription", async t => {
  stub(t, prisma.habitProgram, "findFirst", async () => ({ id: "program", subscriptionStatus: "EXPIRED", xp: 999 }));
  const endsAt = new Date(Date.now() + 86400000);
  stub(t, prisma.payment, "findFirst", async (args: any) => {
    assert.equal(args.where.userId, "user"); assert.equal(args.where.status, "SUCCEEDED");
    assert.ok(args.where.bundleAccessEndsAt.gt instanceof Date);
    return { bundleAccessEndsAt: endsAt };
  });
  const result = await resolveHabitAccessForUser("user");
  assert.equal(result.source, "PREPAID"); assert.equal(result.allowed, true);
});

test("bundle access is account-scoped and excludes expired or refunded purchases", async t => {
  assert.deepEqual(await getStarterBundleAccess(null), { authenticated: false, accessEndsAt: null, remainingDiagnostics: 0 });
  stub(t, prisma.payment, "findMany", async (args: any) => {
    assert.equal(args.where.userId, "user"); assert.equal(args.where.productCode, "STARTER"); assert.equal(args.where.status, "SUCCEEDED");
    assert.ok(args.where.bundleAccessEndsAt.gt instanceof Date);
    return [{ bundleAccessEndsAt: new Date("2027-03-01Z"), bundleRepeatCredits: 2, bundleRepeatUsed: 1 }];
  });
  assert.equal((await getStarterBundleAccess("user")).remainingDiagnostics, 1);
});

test("repeat report credit requires a completed owned analysis and never overwrites pending payments", async t => {
  let analysis: any = null; let reservations = 0; let created: any;
  const order = { id: "bundle", bundleRepeatUsed: 0, bundleRepeatCredits: 1, currency: "rub" };
  t.mock.method(prisma, "$transaction", async (run: any, options: any) => {
    assert.equal(options.isolationLevel, "Serializable");
    return run({ analysis: { findFirst: async (args: any) => { assert.equal(args.where.userId, "user"); assert.equal(args.where.status, "DONE"); return analysis; } },
      payment: { findMany: async () => [order], updateMany: async (args: any) => { assert.equal(args.where.bundleRepeatUsed, 0); reservations++; return { count: 1 }; }, create: async (args: any) => { created = args.data; } } });
  });
  await assert.rejects(claimStarterReport("user", "analysis"), /not ready/);
  analysis = { payment: { status: "PENDING" } };
  await assert.rejects(claimStarterReport("user", "analysis"), /existing payment/);
  analysis = { payment: { status: "SUCCEEDED" } };
  assert.deepEqual(await claimStarterReport("user", "analysis"), { claimed: false });
  assert.equal(reservations, 0);
  analysis = { payment: null };
  assert.deepEqual(await claimStarterReport("user", "analysis"), { claimed: true });
  assert.equal(created.amount, 0); assert.equal(created.sourceBundlePaymentId, "bundle"); assert.equal(created.productCode, "BUNDLE_CREDIT");
  order.bundleRepeatUsed = 1;
  await assert.rejects(claimStarterReport("user", "analysis"), /No included/);
});
