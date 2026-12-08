import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { type TestContext } from "node:test";
import Fastify from "fastify";

process.env.DATABASE_URL ??= "postgresql://test:test@127.0.0.1:1/orken_tests";
process.env.APP_ORIGIN = "https://orken.life";
process.env.PARTNER_CORE_URL = "https://partner-core.example";
process.env.PARTNER_CORE_SERVICE_KEYS_JSON = "";
process.env.PARTNER_CORE_KEY_ID = "test-key";
process.env.PARTNER_CORE_SERVICE_SECRET = "test-secret-value";
const { prisma } = await import("../lib/prisma.js");
const { partnerRoutes } = await import("./partners.js");
const { handleReferralSignup, retryPartnerCoreEvents } = await import("../services/partnerCore.js");

function stub(t: TestContext, model: any, method: string, implementation: (...args: any[]) => unknown) {
  const original = model[method];
  model[method] = t.mock.fn(implementation);
  t.after(() => { model[method] = original; });
}

test("sends a signed click to the same private Core, with a stable key and without visitor identity", async t => {
  const recorded = new Set<string>();
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(input), "https://partner-core.example/api/projects/orken-life/referral-clicks");
    const body = JSON.parse(String(init?.body));
    const headers = new Headers(init?.headers);
    assert.equal(init?.method, "POST");
    assert.ok(headers.get("x-partner-core-signature"));
    assert.match(headers.get("idempotency-key")!, /^orken:click:[0-9a-f-]+$/);
    assert.equal(headers.has("cookie"), false);
    assert.deepEqual(Object.keys(body), ["referralCode"]);
    if (body.referralCode === "FOREIGN-LINK") return Response.json({ error: { code: "referral_link_not_found" } }, { status: 404 });
    if (body.referralCode === "GATEWAY-ERROR") return Response.json({ error: { code: "not_found" } }, { status: 404 });
    recorded.add(headers.get("idempotency-key")!);
    return Response.json({ referralCode: body.referralCode, projectId: "orken" });
  });
  const app = Fastify();
  t.after(() => app.close());
  await app.register(partnerRoutes);
  const clickId = randomUUID();
  const send = (code: string, origin = "https://orken.life", agent = "Mozilla/5.0", arrival = clickId) => app.inject({
    method: "POST", url: "/api/partners/referral-click", payload: { code, clickId: arrival },
    headers: { origin, dnt: "1", "user-agent": agent }
  });
  const inAppBrowser = (headers: Record<string, string>, arrival = clickId) => app.inject({
    method: "POST", url: "/api/partners/referral-click", payload: { code: "ORKEN-LINK", clickId: arrival },
    headers: { "user-agent": "Mozilla/5.0 Telegram-Android/11.3.3", ...headers }
  });
  assert.equal((await send("ORKEN-LINK", "https://foreign.example")).statusCode, 403);
  assert.equal((await inAppBrowser({})).statusCode, 403);
  assert.equal((await inAppBrowser({ origin: "null", "sec-fetch-site": "cross-site" })).statusCode, 403);
  assert.equal((await inAppBrowser({ origin: "https://foreign.example", "sec-fetch-site": "same-origin" })).statusCode, 403);
  assert.equal((await send("../x")).statusCode, 400);
  assert.equal((await send("..")).statusCode, 400);
  assert.equal((await send("ORKEN-LINK", undefined, "TelegramBot (like TwitterBot)")).statusCode, 204);
  assert.equal((await inAppBrowser({ "sec-fetch-site": "same-origin", "sec-purpose": "prefetch" })).statusCode, 204);
  assert.equal((await send("FOREIGN-LINK")).statusCode, 404);
  assert.equal((await send("GATEWAY-ERROR")).statusCode, 503);
  assert.equal(recorded.size, 0);
  const responses = await Promise.all([send("ORKEN-LINK"), send("ORKEN-LINK")]);
  assert.ok(responses.every(response => response.statusCode === 204 && !response.headers["set-cookie"]));
  assert.deepEqual([...recorded], [`orken:click:${clickId}`]);
  const dashArrival = randomUUID();
  assert.equal((await send("-orken", undefined, undefined, dashArrival)).statusCode, 204);
  assert.equal((await send("-ORKEN", undefined, undefined, dashArrival)).statusCode, 204);
  const mobileArrival = randomUUID();
  assert.equal((await inAppBrowser({ "sec-fetch-site": "same-origin" }, mobileArrival)).statusCode, 204);
  assert.equal((await inAppBrowser({ origin: "null", "sec-fetch-site": "same-origin" }, mobileArrival)).statusCode, 204);
  assert.deepEqual([...recorded], [`orken:click:${clickId}`, `orken:click:${dashArrival}`, `orken:click:${mobileArrival}`]);
});

test("new customer signup uses the Core program without a local plan and an outage retries once", async t => {
  const rows = new Map<string, any>();
  const events = new Map<string, any>();
  stub(t, prisma.partnerAffiliateProgram, "findFirst", async () => null);
  stub(t, prisma.partnerAttribution, "findUnique", async ({ where }) => rows.get(where.userId) ?? null);
  stub(t, prisma.partnerAttribution, "create", async ({ data }) => {
    const row = { ...data, id: "fixture-attribution", signupEventStatus: "PENDING" };
    rows.set(data.userId, row); return row;
  });
  stub(t, prisma.partnerAttribution, "updateMany", async ({ where, data }) => {
    Object.assign(rows.get(where.userId), data); return { count: 1 };
  });
  stub(t, prisma.partnerAttribution, "findFirst", async () => null);
  stub(t, prisma.partnerEvent, "findUnique", async ({ where }) => events.get(where.idempotencyKey) ?? null);
  stub(t, prisma.partnerEvent, "upsert", async ({ create }) => {
    const event = { id: create.idempotencyKey, status: "PENDING", ...create };
    events.set(create.idempotencyKey, event); return event;
  });
  stub(t, prisma.partnerEvent, "update", async ({ where, data }) => Object.assign(events.get(where.idempotencyKey ?? where.id), data));
  stub(t, prisma.partnerEvent, "findMany", async () => [...events.values()].filter(event => event.status === "FAILED"));
  const send = t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    assert.equal(url, "https://partner-core.example/api/events/conversions");
    const body = JSON.parse(String(init?.body));
    const headers = new Headers(init?.headers);
    assert.ok(headers.get("x-partner-core-signature"));
    assert.equal(headers.get("idempotency-key"), `orken:${body.externalId}`);
    assert.equal(body.programId, "prog-orken-life");
    assert.equal(body.eventType, "signup");
    assert.equal(body.customerEmailDomain, "example.test");
    assert.ok(!JSON.stringify(body).includes("private@example.test"));
    if (body.referralCode === "BAD-LINK") return Response.json({ error: { code: "referral_program_mismatch" } }, { status: 400 });
    if (events.get(headers.get("idempotency-key")!)?.attempts === undefined) return new Response(null, { status: 503 });
    return Response.json({ commissionTerms: { partnerAccountId: "core-partner" } });
  });
  const customer = { userId: "new-customer", email: "private@example.test", referralCode: "orken-link" };
  const initial = await handleReferralSignup(customer);
  assert.equal(initial?.signupEventStatus, "FAILED");
  assert.equal(initial?.bonusStatus, "NOT_APPLICABLE");
  assert.equal(initial?.partnerCoreProgramId, "prog-orken-life");
  assert.equal((await retryPartnerCoreEvents()).succeeded, 1);
  assert.equal(rows.get(customer.userId).partnerCorePartnerId, "core-partner");
  assert.equal((await handleReferralSignup(customer))?.signupEventStatus, "SUCCEEDED");
  assert.equal(send.mock.callCount(), 2);
  const invalid = await handleReferralSignup({ ...customer, userId: "bad-customer", referralCode: "bad-link" });
  assert.equal(invalid?.signupEventStatus, "SKIPPED");
  assert.equal((await retryPartnerCoreEvents()).attempted, 0);
});
