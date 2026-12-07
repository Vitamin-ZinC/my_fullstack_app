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

test("tracks an eligible ORKEN arrival once without consent or browser identity and rejects other projects", async t => {
  let redirects = 0;
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/embedded-sessions") return Response.json({ token: "server-fixture" });
    if (url.pathname === "/api/embedded/bootstrap") return Response.json({
      project: { id: "orken" },
      programs: [
        { id: "prog-orken-life", project_id: "orken", status: "published" },
        { id: "foreign-program", project_id: "foreign", status: "published" }
      ],
      referralLinks: [
        { code: "ORKEN-LINK", program_id: "prog-orken-life", project_id: "orken", status: "active" },
        { code: "-ORKEN", program_id: "prog-orken-life", project_id: "orken", status: "active" },
        { code: "FOREIGN-LINK", program_id: "foreign-program", project_id: "foreign", status: "active" }
      ]
    });
    assert.ok(["https://affilate.enchantstartup.com/go/ORKEN-LINK", "https://affilate.enchantstartup.com/go/-ORKEN"].includes(url.toString()));
    assert.equal(init?.redirect, "manual");
    assert.equal(init?.headers, undefined);
    redirects += 1;
    return new Response(null, { status: 302, headers: { location: "https://orken.life/?ref=" + url.pathname.split("/").at(-1) } });
  });
  const app = Fastify();
  t.after(() => app.close());
  await app.register(partnerRoutes);
  const clickId = randomUUID();
  const send = (code: string, origin = "https://orken.life", agent = "Mozilla/5.0", arrival = clickId) => app.inject({
    method: "POST", url: "/api/partners/referral-click", payload: { code, clickId: arrival },
    headers: { origin, dnt: "1", "user-agent": agent }
  });
  assert.equal((await send("ORKEN-LINK", "https://foreign.example")).statusCode, 403);
  assert.equal((await send("../x")).statusCode, 400);
  assert.equal((await send("..")).statusCode, 400);
  assert.equal((await send("ORKEN-LINK", undefined, "preview bot")).statusCode, 204);
  assert.equal((await send("FOREIGN-LINK")).statusCode, 204);
  assert.equal(redirects, 0);
  const responses = await Promise.all([send("ORKEN-LINK"), send("ORKEN-LINK")]);
  assert.ok(responses.every(response => response.statusCode === 204 && !response.headers["set-cookie"]));
  assert.equal(redirects, 1);
  const dashArrival = randomUUID();
  assert.equal((await send("-orken", undefined, undefined, dashArrival)).statusCode, 204);
  assert.equal((await send("-ORKEN", undefined, undefined, dashArrival)).statusCode, 204);
  assert.equal(redirects, 2);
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
