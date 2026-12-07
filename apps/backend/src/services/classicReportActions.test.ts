import assert from "node:assert/strict";
import test from "node:test";
import { completeClassicMarketRoles, readSectionActions, verifyClassicMarketRoles } from "./classicReportActions.js";

process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/orken_test";

const role = (name: string) => ({
  name, match: 76,
  why: "Try a practical task alongside your existing work.",
  voiceEvidence: "The recording describes an interest in research.",
  faceEvidence: "The image does not establish a job skill.",
  strengths: "Apply existing experience with practical reports.",
  risks: "Read a sample job description before committing."
});

test("classic report uses real catalog titles and doesn't pass filler off as personal evidence", async () => {
  const { normalizeFullReportValue } = await import("./aiReport.js");
  const input = [role("13-1111.00"), role("Management Analyst"), role("Fantasy Future Architect"), role("15-2051.01")];
  const verified = verifyClassicMarketRoles(input, "ru");
  assert.equal(verified.length, 2);
  assert.equal(verified[0].name, "Аналитик бизнес-процессов");
  const five = completeClassicMarketRoles(verified, "ru");
  const normalized = normalizeFullReportValue({ top_roles: five }, "ru");
  assert.equal(new Set(normalized.top_roles.map(r => r.sourceUrl)).size, 5);
  assert.deepEqual(normalized.top_roles.slice(0, 2), verified);
  assert.ok(normalized.top_roles.slice(2).every(r => r.match === 0 && !r.voiceEvidence && !r.faceEvidence && !r.strengths));
  assert.equal(normalizeFullReportValue({ top_roles: input }, "en").top_roles[0].sourceUrl, undefined);
  assert.equal(verifyClassicMarketRoles([role("13-1111.00")], "en")[0].name, "Management Analyst");
});

test("saved section actions keep valid practical goals and reject fabricated percentages", async () => {
  const { normalizeFullReportValue } = await import("./aiReport.js");
  const summary = { risk: "Trying five things can make results hard to compare.", action: "Test one role by Friday.", goal: "Complete one test task." };
  const source = { summary, face: { ...summary, goal: "Gain a 90% leadership rating." }, madeUp: summary };
  assert.deepEqual(readSectionActions(source), { summary });
  assert.deepEqual(normalizeFullReportValue({ section_actions: source }, "en").section_actions, { summary });
  assert.equal(normalizeFullReportValue({}, "en").section_actions, undefined);
});
