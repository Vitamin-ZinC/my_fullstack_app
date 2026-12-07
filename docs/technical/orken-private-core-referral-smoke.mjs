import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import pg from "pg";
import { createPartnerCoreServer, signServiceRequest } from "./dist-server/server/partnerCore.js";
import { PostgresPartnerCoreStore } from "./dist-server/server/postgresPartnerCore.js";

const connectionString = process.env.PARTNER_CORE_TEST_DATABASE_URL;
const database = new URL(connectionString);
assert.equal(database.hostname, "127.0.0.1");
assert.equal(database.pathname, "/orken_referral_qa");
const sql = new pg.Pool({ connectionString });
const secret = "disposable-orken-referral-qa-secret";
const store = new PostgresPartnerCoreStore({ connectionString, secret });
const server = createPartnerCoreServer(store, {
  serviceAuth: { rateLimit: false, principals: [{ keyId: "qa-orken", secret, scopes: ["events:write"], projectIds: ["orken"] }] },
});
const projectId = "orken-life";
const programId = "prog-orken-life";
const clickPath = "/api/projects/orken-life/referral-clicks";
const key = () => `orken:click:${randomUUID()}`;

async function click(referralCode, idempotencyKey, path = clickPath, authenticate = true) {
  const body = JSON.stringify({ referralCode });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const headers = { "content-type": "application/json", "idempotency-key": idempotencyKey };
  if (authenticate) Object.assign(headers, {
    "x-partner-core-key-id": "qa-orken",
    "x-partner-core-timestamp": timestamp,
    "x-partner-core-signature": signServiceRequest({ method: "POST", path, timestamp, body, secret }),
  });
  const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: "POST", body, headers });
  return { status: response.status, body: await response.json() };
}

try {
  const initial = await sql.query("SELECT to_regclass('public.referral_links') as existing");
  assert.equal(initial.rows[0].existing, null, "Refusing to use a populated database");
  await store.init({ seed: true });
  const registration = await store.registerPartner({
    projectId, email: "referral-fixture@example.test", password: "only-for-test-1234",
    displayName: "Referral QA", accountType: "individual", idempotencyKey: randomUUID(),
  });
  const partnerAccountId = registration.partner.id;
  const session = { projectId, sessionToken: registration.sessionToken };
  await sql.query("UPDATE partner_project_access SET status = 'approved' WHERE partner_account_id = $1 AND project_id = 'orken'", [partnerAccountId]);
  const createLink = async channel => (await store.createPartnerReferralLink({
    ...session, channel, programId, idempotencyKey: randomUUID(),
  })).referralLink;
  const primary = await createLink("Referral QA one");
  const secondary = await createLink("Referral QA two");
  const foreign = await sql.query("SELECT code FROM referral_links WHERE status = 'active' AND project_id != 'orken' LIMIT 1");
  assert.ok(foreign.rows[0]?.code, "Expected a seeded link from another project");
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  assert.equal((await click(primary.code, key(), clickPath, false)).status, 401);
  assert.equal((await click(primary.code, key(), "/api/projects/enchant/referral-clicks")).status, 403);
  assert.equal((await click(foreign.rows[0].code, key())).status, 404);
  const clickKey = key();
  for (const result of await Promise.all(Array.from({ length: 6 }, () => click(primary.code, clickKey)))) {
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.referralCode, primary.code);
  }
  assert.equal((await click(secondary.code, clickKey)).status, 409);

  for (const eventType of ["signup", "payment"]) {
    await sql.query(
      "INSERT INTO conversion_events(program_id, referral_link_id, partner_account_id, external_id, payable_event, amount_cents, raw_payload) VALUES ($1, $2, $3, $4, $5, 0, $6)",
      [programId, primary.id, partnerAccountId, randomUUID(), eventType, { eventType }],
    );
  }
  const { overview } = await store.partnerDashboard(session);
  assert.equal(overview.clicks, 1);
  assert.equal(overview.signups, 1);
  console.log("PRIVATE_CORE_REFERRAL_OK: 6 repeated requests counted as 1, project isolation passed, only signup counted");
} finally {
  if (server.listening) await new Promise(resolve => server.close(resolve));
  await store.close();
  await sql.end();
}
