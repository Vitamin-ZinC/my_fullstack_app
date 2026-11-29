import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import test from "node:test";
import Fastify from "fastify";
import rawBody from "fastify-raw-body";

const secret = "synthetic-report-callback-signing-secret";
process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/orken_test";
process.env.REPORT_PAYMENT_GATE_CALLBACK_SECRET = secret;
process.env.REPORT_PAYMENT_GATE_ENABLED = "true";
process.env.REPORT_PAYMENT_GATE_KEY = "synthetic-test-key";
const { prisma } = await import("../lib/prisma.js");
const { paymentRoutes } = await import("./payments.js");
function stub(t: any, object: any, method: string, fn: any) { const original = object[method]; object[method] = fn; t.after(() => { object[method] = original; }); }

test("checkout freezes bundle composition and currency, retries one Gate order and separates Stripe", async t => {
  const app = Fastify(); t.after(() => app.close()); await app.register(paymentRoutes);
  let payment: any = null; let calls = 0;
  let config = { enabled: true, nameRu: "Пакет", nameEn: "Bundle", amountEur: 1200, amountRub: 100000, navigatorMonths: 3, repeatDiagnostics: 1 };
  stub(t, prisma.session, "findFirst", async () => ({ id: "session", userId: "user", guestToken: "synthetic", locale: "ru" }));
  stub(t, prisma.analysis, "findFirst", async () => ({ id: "analysis", userId: "user", sessionId: "session", status: "DONE", payment, locale: "ru" }));
  stub(t, prisma.appSetting, "findUnique", async () => ({ value: config }));
  stub(t, prisma.appSetting, "findMany", async () => [{ key: "report_price_amount", value: 500 }, { key: "report_price_currency", value: "eur" }]);
  stub(t, prisma, "$transaction", async (run: any) => run({ payment: {
    createMany: async ({ data }: any) => { if (!payment) payment = { id: "order", status: "PENDING", productCode: "REPORT", ...data }; return { count: 1 }; },
    findUniqueOrThrow: async () => payment,
    updateMany: async ({ data }: any) => { Object.assign(payment, data); return { count: 1 }; }
  }, analyticsEvent: { create: async () => ({}) } }));
  t.mock.method(globalThis, "fetch", async (_url: any, options: any) => {
    calls++; const body = JSON.parse(options.body);
    assert.equal(body.mode, "payment");
    assert.equal(body.provider, payment.productCode === "STARTER" && payment.currency === "rub" ? "betatransfer" : "stripe");
    const id = randomUUID();
    return Response.json({ id, url: `https://pay.enchantstartup.com/checkout/${id}`, amount: payment.amount, currency: payment.currency, metadata: { callback_contract: "payment_gate_signed_v1" } });
  });
  const send = (productCode: string, currency = "rub") => app.inject({ method: "POST", url: "/api/payments/create-checkout-session", headers: { "x-guest-token": "synthetic" }, payload: { analysisId: "analysis", productCode, currency } });
  const first = await send("STARTER"); assert.equal(first.statusCode, 200, first.body);
  assert.equal(first.json().amount, 100000); assert.equal(payment.bundleNavigatorMonths, 3); assert.equal(payment.bundleBaseEurAmount, 1200);
  config = { ...config, amountRub: 200000, amountEur: 9900, navigatorMonths: 6, repeatDiagnostics: 2 };
  assert.equal((await send("STARTER", "eur")).statusCode, 409);
  assert.equal((await send("REPORT")).statusCode, 409);
  assert.equal((await send("STARTER")).json().amount, 100000);
  assert.equal(payment.bundleNavigatorMonths, 3); assert.equal(payment.bundleRepeatCredits, 1); assert.equal(payment.bundleBaseEurAmount, 1200); assert.equal(calls, 1);
  payment = null;
  assert.equal((await send("REPORT", "eur")).json().amount, 500); assert.equal(calls, 2);
  payment = null;
  assert.equal((await send("STARTER", "eur")).json().amount, 9900);
  assert.equal(payment.gateProvider, "stripe");
  assert.equal(payment.bundleNavigatorMonths, 6);
  assert.equal((await send("STARTER", "rub")).statusCode, 409);
  assert.equal((await send("STARTER", "eur")).json().amount, 9900); assert.equal(calls, 3);
});

test("bundle fulfillment rejects a wrong provider and grants the purchased snapshot exactly once", async t => {
  const app = Fastify(); t.after(() => app.close());
  await app.register(rawBody, { field: "rawBody", global: false, encoding: false, runFirst: true });
  await app.register(paymentRoutes);
  const payment: any = { id: "bundle-order", viaPaymentGate: true, gateCheckoutId: randomUUID(), gateProvider: null, productCode: "STARTER",
    amount: 100000, currency: "rub", status: "PENDING", userId: "user", analysisId: "analysis", bundleNavigatorMonths: 3, bundleRepeatUsed: 0 };
  let activations = 0;
  stub(t, prisma.payment, "findUnique", async () => ({ ...payment }));
  stub(t, prisma.partnerAttribution, "findUnique", async () => null);
  stub(t, prisma, "$transaction", async (run: any) => run({ payment: {
    updateMany: async ({ where, data }: any) => { if (payment.status !== where.status) return { count: 0 }; Object.assign(payment, data); return { count: 1 }; },
    update: async ({ data }: any) => { activations++; Object.assign(payment, data); }
  }, analysis: { findUniqueOrThrow: async () => ({ locale: "ru", sessionId: "session" }) }, analyticsEvent: { create: async () => ({}) } }));
  const send = (patch = {}) => {
    const payload = JSON.stringify({ id: randomUUID(), schema_version: "1", event_created_at: "2026-11-28T12:00:00Z", payment_session_id: payment.gateCheckoutId,
      provider_session_id: "beta-synthetic", provider: "betatransfer", event_type: "payment.updated", status: "completed", amount: 100000, currency: "rub",
      metadata: { orken_report_order: payment.id, raw_status: "success" }, ...patch });
    const timestamp = String(Math.floor(Date.now() / 1000));
    return app.inject({ method: "POST", url: "/api/webhooks/payment-gate", payload, headers: { "content-type": "application/json",
      "x-payment-gate-contract": "payment_gate_signed_v1", "x-payment-gate-timestamp": timestamp,
      "x-payment-gate-signature": createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex") } });
  };
  assert.equal((await send({ provider: "stripe", event_type: "checkout.session.completed", status: "paid" })).statusCode, 409);
  assert.equal((await send()).statusCode, 200); assert.equal((await send()).statusCode, 200);
  assert.equal(activations, 1); assert.equal(payment.bundleRepeatUsed, 0);
  assert.equal(payment.bundleAccessEndsAt.toISOString(), "2027-02-28T12:00:00.000Z");
  Object.assign(payment, { gateProvider: "stripe", gateCheckoutId: randomUUID(), status: "PENDING", amount: 1200, currency: "eur" });
  assert.equal((await send({ amount: 1200, currency: "eur" })).statusCode, 409);
  const stripePaid = { provider: "stripe", event_type: "checkout.session.completed", status: "paid", amount: 1200, currency: "eur" };
  assert.equal((await send(stripePaid)).statusCode, 200);
  assert.equal((await send(stripePaid)).statusCode, 200);
  assert.equal(payment.status, "SUCCEEDED"); assert.equal(activations, 2);
  assert.equal(payment.bundleAccessEndsAt.toISOString(), "2027-02-28T12:00:00.000Z");
});

test("bundle purchases and included diagnostic claims require a durable user account", async t => {
  const app = Fastify(); t.after(() => app.close()); await app.register(paymentRoutes);
  stub(t, prisma.session, "findFirst", async () => ({ id: "guest", userId: null, guestToken: "synthetic", locale: "ru" }));
  stub(t, prisma.analysis, "findFirst", async () => ({ id: "analysis", status: "DONE", payment: null }));
  const headers = { "x-guest-token": "synthetic" };
  assert.equal((await app.inject({ method: "POST", url: "/api/payments/create-checkout-session", headers, payload: { analysisId: "analysis", productCode: "STARTER", currency: "rub" } })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/api/payments/bundle-access" })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/api/payments/claim-bundle-report", headers, payload: { analysisId: "analysis" } })).statusCode, 401);
});

test("pending checkout quotes are account scoped and retain the purchased bundle fields", async t => {
  const app = Fastify(); t.after(() => app.close()); await app.register(paymentRoutes);
  assert.equal((await app.inject({ method: "GET", url: "/api/payments/order/analysis" })).statusCode, 401);
  stub(t, prisma.session, "findFirst", async () => ({ id: "session", userId: "user", guestToken: "synthetic", locale: "ru" }));
  let owned = true;
  stub(t, prisma.analysis, "findFirst", async (args: any) => {
    assert.equal(args.where.OR[1].userId, "user");
    return owned ? { payment: { productCode: "STARTER", status: "PENDING", amount: 100000, currency: "rub", bundleName: "Reserved", bundleNavigatorMonths: 3, bundleRepeatCredits: 1 } } : null;
  });
  const headers = { "x-guest-token": "synthetic" };
  const response = await app.inject({ method: "GET", url: "/api/payments/order/analysis", headers });
  assert.equal(response.statusCode, 200); assert.equal(response.json().order.navigatorMonths, 3);
  assert.equal(response.json().order.bundleName, "Reserved");
  assert.equal(response.json().order.gateCheckoutId, undefined);
  owned = false;
  assert.equal((await app.inject({ method: "GET", url: "/api/payments/order/other", headers })).statusCode, 404);
});

test("report fulfillment binds the signed callback to one order and counts replays once", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(rawBody, { field: "rawBody", global: false, encoding: false, runFirst: true });
  await app.register(paymentRoutes);
  const payment = {
    id: "order-1", viaPaymentGate: true, gateCheckoutId: randomUUID(), gateProvider: null as string | null,
    amount: 300, currency: "usd", status: "PENDING", userId: null, analysisId: "analysis-1", promoCodeId: "promo-1"
  };
  let analytics = 0;
  let redemptions = 0;
  const previousFind = prisma.payment.findUnique;
  prisma.payment.findUnique = t.mock.fn(async ({ where }: { where: { id: string } }) => where.id === payment.id ? { ...payment } : null) as unknown as typeof previousFind;
  t.after(() => { prisma.payment.findUnique = previousFind; });
  const previousTransaction = prisma.$transaction;
  prisma.$transaction = t.mock.fn(async (run: (tx: object) => Promise<unknown>) => run({
    payment: { updateMany: async ({ where, data }: { where: { id: string; status: string }; data: object }) => {
      if (where.id !== payment.id || where.status !== payment.status) return { count: 0 };
      Object.assign(payment, data);
      return { count: 1 };
    } },
    promoCode: { update: async () => { redemptions += 1; } },
    analysis: { findUniqueOrThrow: async () => ({ locale: "en", sessionId: "session-1" }) },
    analyticsEvent: { create: async () => { analytics += 1; } }
  })) as unknown as typeof previousTransaction;
  t.after(() => { prisma.$transaction = previousTransaction; });
  const event = {
    id: randomUUID(), schema_version: "1", payment_session_id: payment.gateCheckoutId, provider_session_id: "cs_synthetic",
    provider: "stripe", event_type: "checkout.session.completed", status: "paid", amount: 300, currency: "usd",
    metadata: { orken_report_order: payment.id }
  };
  const send = (event: object, signingSecret = secret) => {
    const payload = JSON.stringify(event);
    const timestamp = String(Math.floor(Date.now() / 1000));
    return app.inject({ method: "POST", url: "/api/webhooks/payment-gate", payload, headers: {
      "content-type": "application/json", "x-payment-gate-contract": "payment_gate_signed_v1",
      "x-payment-gate-timestamp": timestamp,
      "x-payment-gate-signature": createHmac("sha256", signingSecret).update(`${timestamp}.${payload}`).digest("hex")
    } });
  };
  assert.equal((await send(event, "invalid-signing-secret")).statusCode, 401);
  assert.equal((await send({ ...event, payment_session_id: randomUUID() })).statusCode, 409);
  assert.equal((await send({ ...event, amount: 299 })).statusCode, 409);
  assert.equal((await send({ ...event, status: "unpaid" })).statusCode, 200);
  assert.equal(payment.status, "PENDING");
  assert.equal((await send(event)).statusCode, 200);
  assert.equal((await send(event)).statusCode, 200);
  assert.equal(payment.status, "SUCCEEDED");
  assert.equal(payment.gateProvider, "stripe");
  assert.equal(analytics, 1);
  assert.equal(redemptions, 1);
});
