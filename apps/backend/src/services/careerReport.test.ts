import assert from "node:assert/strict";
import test from "node:test";
import { buildCareerMessages, careerEvidence, parseCareerDraft, readCareerReport } from "./careerReport.js";

process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/orken_test";
process.env.OPENAI_API_KEY = "synthetic-test-key";
process.env.ORKEN_LLM_API_KEY = "";
process.env.OPENAI_BASE_URL = "https://gateway.example.invalid/v1";
process.env.OPENAI_ASYNC_REPORTS_ENABLED = "false";

const evidence = ["I prepare reports for the operations team."];
const ids = ["13-1111.00", "13-1161.00", "15-2051.01"];

function draft() {
  return {
    goal: "Complete one process improvement brief.",
    rationale: "Try a focused extension of your work with reports.",
    artifact: "A brief and a short feedback log",
    recommendedRoleId: ids[0],
    evidence: ["reports for the operations team"],
    marketRoles: ids.map(roleId => ({ roleId, why: "Your interests may carry over to this work.", sampleDay: "Document a process and discuss one finding.", skillsToCheck: ["Writing", "Analysis", "Interviewing"], experiment: "Draft a two-page outline and show it to a colleague." })),
    hypotheses: ["Workflow prototyper", "Feedback scenario designer"].map(title => ({ title, baseRoleId: ids[0], opportunity: "Prototype a tool for reviewing process changes.", experiment: "Run the prototype on one fictional scenario.", successCheck: "A colleague can reproduce the test." })),
    risks: ["Unclear scope", "No external input", "Unclear decision"].map(signal => ({ signal, impact: "The brief may not be actionable.", action: "Set a criterion with a colleague.", check: "A criterion is recorded." })),
    metrics: ["Drafts", "Feedback conversations", "Test cases"].map(label => ({ label, unit: "count", day7: 0, day14: 1, day30: 2 })),
    weeks: ["Select a process", "Create a draft", "Review the draft", "Publish a brief"].map(goal => ({
      goal, whyNow: "Keep the scope small.", deliverable: "Collect work in a brief.", doneWhen: "One colleague has read the draft.",
      actions: [{ task: "Draft a review question.", minutes: 15 }, { task: "Work through an example.", minutes: 30 }]
    })),
    minimumAction: "Note one improvement opportunity.",
    nextReview: "Compare the first and last versions against colleague feedback."
  };
}

test("V2 resolves catalog titles in both languages and keeps IDs and sources out of model control", async () => {
  const { normalizeFullReportValue } = await import("./aiReport.js");
  assert.equal(normalizeFullReportValue({}, "en").career_path, undefined);
  const en = parseCareerDraft(draft(), evidence, "en");
  const ru = parseCareerDraft(draft(), evidence, "ru");
  assert.equal(en.marketRoles[0].title, "Management Analyst");
  assert.match(ru.marketRoles[0].title, /[\p{Script=Cyrillic}]/u);
  assert.equal(en.marketRoles.length + en.hypotheses.length, 5);
  assert.ok(en.marketRoles.every(role => role.sourceUrl === "https://www.onetonline.org/link/summary/" + role.roleId));
  assert.deepEqual(normalizeFullReportValue({ career_path: en }, "en").career_path, en);
  assert.match(buildCareerMessages("ru", evidence).systemPrompt, /in Russian/);
  assert.match(buildCareerMessages("en", evidence).systemPrompt, /in English/);
  assert.deepEqual(careerEvidence(null, { love: [], good_at: [], world_needs: [], paid_for: [] }), []);
  assert.ok(parseCareerDraft({ ...draft(), evidence: [] }, [], "en"));
});

test("V2 rejects invalid selections, invented proof and incomplete or fabricated metrics", () => {
  const value = draft();
  assert.throws(() => parseCareerDraft({ ...value, evidence: ["I have led a dozen companies."] }, evidence, "en"), /evidence quote/i);
  assert.throws(() => parseCareerDraft({ ...value, marketRoles: [value.marketRoles[0], value.marketRoles[1], { ...value.marketRoles[2], roleId: "00-0000.00" }] }, evidence, "en"), /catalog/);
  assert.throws(() => parseCareerDraft({ ...value, marketRoles: [value.marketRoles[0], value.marketRoles[0], value.marketRoles[2]] }, evidence, "en"), /structure/);
  assert.throws(() => parseCareerDraft({ ...value, hypotheses: [value.hypotheses[0], value.hypotheses[0]] }, evidence, "en"), /structure/);
  assert.throws(() => parseCareerDraft({ ...value, weeks: value.weeks.slice(0, 3) }, evidence, "en"));
  assert.throws(() => parseCareerDraft({ ...value, goal: "Become 93% compatible with the role." }, evidence, "en"));
  assert.throws(() => parseCareerDraft({ ...value, metrics: [{ ...value.metrics[0], day7: 6 }, ...value.metrics.slice(1)] }, evidence, "en"));
  const report = parseCareerDraft(value, evidence, "en");
  report.marketRoles[0].sourceUrl = "https://example.org/career";
  assert.equal(readCareerReport(report), undefined);
});

test("V2 preview requires a verified admin session, and switching off affects only selection for new reports", async t => {
  const { createAdminSessionToken } = await import("../lib/auth.js");
  const { prisma } = await import("../lib/prisma.js");
  const { resolveNewReportFormat, selectReportFormat } = await import("./reportFormat.js");
  let setting: unknown;
  const model = prisma.appSetting;
  const findUnique = model.findUnique;
  model.findUnique = t.mock.fn(async () => setting === undefined ? null : { value: setting }) as unknown as typeof model.findUnique;
  t.after(() => { model.findUnique = findUnique; });
  const token = await createAdminSessionToken();
  assert.equal(await resolveNewReportFormat(token), 1);
  setting = "preview";
  assert.equal(await resolveNewReportFormat(undefined), 1);
  assert.equal(await resolveNewReportFormat("fake-admin-session"), 1);
  assert.equal(await resolveNewReportFormat([token]), 1);
  const pinned = await resolveNewReportFormat(token);
  assert.equal(pinned, 2);
  setting = "career";
  assert.equal(await resolveNewReportFormat(undefined), 2);
  setting = "classic";
  assert.equal(await resolveNewReportFormat(token), 1);
  assert.equal(pinned, 2);
  assert.equal(selectReportFormat({ enabled: true }, true), 1);
});

test("the generation pipeline only calls the career prompt for a pinned V2 analysis", async t => {
  const { buildFallbackReport, buildFallbackFreeReport } = await import("./report.js");
  const { generateOpenAiReport } = await import("./aiReport.js");
  const { prisma } = await import("../lib/prisma.js");
  const model = prisma.promptTemplate;
  const findFirst = model.findFirst;
  const originalFetch = globalThis.fetch;
  t.after(() => { model.findFirst = findFirst; globalThis.fetch = originalFetch; });
  model.findFirst = t.mock.fn(async () => null) as unknown as typeof model.findFirst;
  const answers = { love: evidence, good_at: [], world_needs: [], paid_for: [] };
  const report = buildFallbackReport(answers, "en");
  const standardOutput = { ...report, ...buildFallbackFreeReport(report, "en") };
  const verifiedIds = [...ids, "43-4051.00", "27-1024.00"];
  const summary = { risk: "Trying multiple roles at once makes comparisons difficult.", action: "Test one role by Friday.", goal: "Complete one test task." };
  let careerCalls = 0;
  let classicActionCalls = 0;
  globalThis.fetch = async (url, options) => {
    const request = new Request(url, options);
    assert.equal(new URL(request.url).hostname, "gateway.example.invalid");
    const body = await request.json() as { messages: Array<{ content: unknown }>; model: string };
    const career = JSON.stringify(body.messages).includes("orken_career_report_v2");
    const enhanced = JSON.stringify(body.messages).includes("section_actions");
    if (career) careerCalls += 1;
    if (enhanced && !String(body.messages[0]?.content).includes("You repair report-generation JSON")) classicActionCalls += 1;
    const output = enhanced ? { ...standardOutput, top_roles: verifiedIds.map(name => ({ ...report.top_roles[0], name })), section_actions: { summary } } : standardOutput;
    return Response.json({ id: "synthetic", object: "chat.completion", created: 1, model: body.model,
      choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(career ? draft() : output) }, finish_reason: "stop" }] });
  };
  const context = { analysisId: "format-test", locale: "en", answers, mediaAssets: [] };
  const v1 = await generateOpenAiReport({ ...context, reportFormatVersion: 1 });
  assert.ok(v1);
  assert.equal(v1.report.career_path, undefined);
  assert.equal(careerCalls, 0);
  const v2 = await generateOpenAiReport({ ...context, reportFormatVersion: 2 });
  assert.ok(v2);
  assert.equal(v2.report.career_path?.formatVersion, 2);
  assert.equal(v2.promptVersions.full, v1.promptVersions.full);
  assert.equal(careerCalls, 1);
  const publicReport = await generateOpenAiReport({ ...context, reportFormatVersion: 1, enhanceClassic: true });
  assert.ok(publicReport);
  assert.deepEqual(publicReport.report.section_actions?.summary, summary);
  assert.ok(publicReport.report.top_roles.every(role => role.sourceUrl));
  assert.equal(publicReport.report.career_path, undefined);
  assert.equal(classicActionCalls, 2);
  assert.equal(careerCalls, 1);
});
