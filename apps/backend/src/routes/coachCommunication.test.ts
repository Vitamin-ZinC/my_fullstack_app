import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import Fastify from "fastify";
import cookie from "@fastify/cookie";

process.env.DATABASE_URL ??= "postgresql://test:test@127.0.0.1:1/orken_test";
const { prisma } = await import("../lib/prisma.js");
const { coachWorkspaceRoutes } = await import("./coachWorkspace.js");
const { createPartnerPortalSession } = await import("../services/partnerPortal.js");

function stub(t: TestContext, model: any, name: string, value: (...args: any[]) => unknown) {
  const original = model[name];
  model[name] = t.mock.fn(value);
  t.after(() => { model[name] = original; });
}

async function appFor(t: TestContext) {
  const app = Fastify();
  t.after(() => app.close());
  await app.register(cookie);
  await app.register(coachWorkspaceRoutes);
  return app;
}

test("coach reads a late-created Navigator only with the corresponding separate consent", async t => {
  const profile = { id: "coach-1", partnerCorePartnerId: "partner-1", displayName: "Coach", status: "APPROVED" };
  let storedSession: any;
  stub(t, prisma.partnerPortalSession, "create", async ({ data }) => (storedSession = { id: "session", ...data }));
  stub(t, prisma.partnerPortalSession, "findFirst", async () => storedSession);
  stub(t, prisma.partnerPortalSession, "update", async () => storedSession);
  stub(t, prisma.coachProfile, "findUnique", async () => profile);
  const session = await createPartnerPortalSession({ sessionToken: "test-core", expiresIn: 1800, partner: { id: profile.partnerCorePartnerId, displayName: profile.displayName, status: "APPROVED" } });
  const headers = { cookie: `orken_partner_session=${session.rawSessionToken}` };
  const now = new Date();
  let journalConsentAt: Date | null = null;
  let includeJournal = true;
  let lookups = 0;
  stub(t, prisma.coachClientRelationship, "findFirst", async ({ where }) => {
    assert.equal(where.coachProfileId, profile.id);
    if (where.id !== "rel-1") return null;
    return {
      id: "rel-1", userId: "client-1", user: { name: "Client" }, status: "ACTIVE", funding: "SELF_FUNDED",
      metricsConsentAt: now, journalConsentAt, habitProgram: null, messages: [], assignments: [], habitAssignments: []
    };
  });
  stub(t, prisma.habitProgram, "findFirst", async ({ where, include }) => {
    lookups++;
    assert.deepEqual(where, { userId: "client-1", status: "ACTIVE" });
    assert.equal(Boolean(include.insights), includeJournal && Boolean(journalConsentAt));
    return {
      dailyMetrics: [{ date: now, energy: 7, clarity: 8, stability: 9 }],
      enrollments: [],
      ...(include.insights ? { insights: [{ id: "insight", text: "Shared insight", source: "user", createdAt: now }] } : {})
    };
  });
  const app = await appFor(t);
  const read = () => app.inject({ url: "/api/coach/clients/rel-1", headers });
  const hidden = await read();
  assert.equal(hidden.statusCode, 200);
  assert.equal(hidden.json().client.latestEnergy, 7);
  assert.deepEqual(hidden.json().insights, []);
  journalConsentAt = now;
  assert.equal((await read()).json().insights[0].text, "Shared insight");
  includeJournal = false;
  const summary = await app.inject({ url: "/api/coach/clients/rel-1?journal=0", headers });
  assert.equal(summary.json().client.journalConsent, true);
  assert.deepEqual(summary.json().insights, []);
  includeJournal = true;
  journalConsentAt = null;
  assert.deepEqual((await read()).json().insights, []);
  assert.equal((await app.inject({ url: "/api/coach/clients/other", headers })).statusCode, 404);
  assert.equal(lookups, 4);
});

test("accepting an invite activates the existing pending relationship once without opening the journal", async t => {
  const client = { id: "client-session", userId: "client-1", guestToken: "guest", locale: "ru" };
  stub(t, prisma.session, "findFirst", async () => client);
  stub(t, prisma.coachClientInvite, "findFirst", async () => ({ id: "invite-1", coachProfileId: "coach-1" }));
  let claimed = false;
  let activated = 0;
  stub(t, prisma, "$transaction", async action => action({
    $queryRaw: async () => [],
    coachClientInvite: {
      updateMany: async ({ where }: any) => {
        assert.equal(where.acceptedAt, null);
        if (claimed) return { count: 0 };
        claimed = true;
        return { count: 1 };
      },
      update: async ({ data }: any) => assert.equal(data.relationshipId, "rel-1")
    },
    coachClientRelationship: {
      findFirst: async () => ({ id: "rel-1", status: "PENDING" }),
      update: async ({ where, data }: any) => {
        activated++;
        assert.equal(where.id, "rel-1");
        assert.equal(data.status, "ACTIVE");
        assert.ok(data.metricsConsentAt instanceof Date);
        assert.equal(data.journalConsentAt, null);
        return { id: "rel-1", ...data };
      }
    }
  }));
  const app = await appFor(t);
  const accept = () => app.inject({
    url: "/api/habits/coaching/invitations/accept", method: "POST",
    headers: { "x-session-id": client.id, "x-guest-token": client.guestToken },
    payload: { token: "synthetic-invite-token-for-test", metricsConsent: true, journalConsent: false }
  });
  const response = await accept();
  assert.equal(response.statusCode, 201);
  assert.deepEqual(response.json(), { relationshipId: "rel-1", status: "ACTIVE" });
  assert.equal((await accept()).statusCode, 404);
  assert.equal(activated, 1);
});

test("revoking journal consent releases the owning coach's outstanding access request", async t => {
  const profile = { id: "coach-1", partnerCorePartnerId: "partner-1", displayName: "Coach", status: "APPROVED" };
  let storedSession: any;
  stub(t, prisma.partnerPortalSession, "create", async ({ data }) => (storedSession = { id: "session", ...data }));
  stub(t, prisma.partnerPortalSession, "findFirst", async () => storedSession);
  stub(t, prisma.partnerPortalSession, "update", async () => storedSession);
  stub(t, prisma.coachProfile, "findUnique", async () => profile);
  const session = await createPartnerPortalSession({ sessionToken: "test-core", expiresIn: 1800, partner: { id: profile.partnerCorePartnerId, displayName: profile.displayName, status: "APPROVED" } });
  const headers = { cookie: `orken_partner_session=${session.rawSessionToken}` };
  const client = { id: "client-session", userId: "client-1", guestToken: "guest", locale: "ru" };
  const relationship = {
    id: "rel-1", coachProfileId: profile.id, userId: client.userId, status: "ACTIVE", startedAt: new Date(),
    metricsConsentAt: new Date(), journalConsentAt: new Date() as Date | null
  };
  stub(t, prisma.session, "findFirst", async () => client);
  stub(t, prisma.habitProgram, "findFirst", async () => ({ id: "program-1" }));
  let ownedReads = 0;
  let waiting: () => void = () => {};
  const reachedWait = new Promise<void>(resolve => { waiting = resolve; });
  stub(t, prisma.coachClientRelationship, "findFirst", async ({ where }) => {
    assert.ok(where.coachProfileId === profile.id || where.userId === client.userId);
    if (where.id === relationship.id && where.coachProfileId && ++ownedReads === 3) waiting();
    return where.id === relationship.id ? { ...relationship } : null;
  });
  stub(t, prisma.coachClientRelationship, "update", async ({ data }) => Object.assign(relationship, data));

  const app = await appFor(t);
  assert.equal((await app.inject({ url: "/api/coach/clients/other/journal-access", headers })).statusCode, 404);
  assert.equal((await app.inject({ url: "/api/coach/clients/rel-1/journal-access" })).statusCode, 401);
  const url = await app.listen({ host: "127.0.0.1", port: 0 });
  const endpoint = url + "/api/coach/clients/rel-1/journal-access";
  const response = await fetch(endpoint, { headers, signal: AbortSignal.timeout(3000) });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  assert.deepEqual(await response.json(), { allowed: true });
  const live = fetch(endpoint + "?after=1", { headers, signal: AbortSignal.timeout(1500) });
  await Promise.race([reachedWait, live.then(() => assert.fail("access request did not wait"))]);
  const revoke = await app.inject({
    method: "PATCH", url: "/api/habits/coaching/rel-1/consent",
    headers: { "x-session-id": client.id, "x-guest-token": client.guestToken },
    payload: { metricsConsent: true, journalConsent: false }
  });
  assert.equal(revoke.statusCode, 200);
  assert.equal(revoke.json().metricsConsent, true);
  assert.deepEqual(await (await live).json(), { allowed: false });
});

test("completing an owned assignment enqueues one expert notification and retries do not duplicate it", async t => {
  const client = { id: "client-session", userId: "client-1", guestToken: "guest", locale: "ru" };
  stub(t, prisma.session, "findFirst", async () => client);
  let open = true;
  const notifications: any[] = [];
  stub(t, prisma, "$transaction", async action => action({
    coachAssignment: {
      updateMany: async ({ where, data }: any) => {
        assert.deepEqual({ ...where, id: undefined }, { id: undefined, userId: client.userId, status: "OPEN" });
        if (where.id !== "owned" || !open) return { count: 0 };
        assert.equal(data.status, "COMPLETED");
        open = false;
        return { count: 1 };
      },
      findUniqueOrThrow: async ({ where }: any) => {
        assert.equal(where.id, "owned");
        return { relationshipId: "rel-1" };
      },
    },
    coachNotification: { create: async ({ data }: any) => notifications.push(data) },
  }));
  const app = await appFor(t);
  const complete = (id: string) => app.inject({
    method: "POST", url: `/api/habits/coaching/assignments/${id}/complete`,
    headers: { "x-session-id": client.id, "x-guest-token": client.guestToken },
    payload: {},
  });
  assert.equal((await complete("foreign")).statusCode, 404);
  assert.equal((await complete("owned")).statusCode, 200);
  assert.equal((await complete("owned")).statusCode, 404);
  assert.equal(notifications.length, 1);
  assert.deepEqual(notifications[0], {
    kind: "ASSIGNMENT_COMPLETED", assignmentId: "owned", relationshipId: "rel-1", availableAt: notifications[0].availableAt,
  });
});
