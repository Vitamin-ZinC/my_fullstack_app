import assert from "node:assert/strict";
import test, { after } from "node:test";
import { copyFile, mkdtemp, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { ALMA_JOB_PILOT_SETTING, REPORT_FORMAT_SETTING, type AudioSignalAnalysis } from "@levelup/contracts";
import { almaJobRecording, buildAlmaJobMessages, parseAlmaJobDraft, readAlmaJobPortrait, readAlmaJobReport } from "./almaJobReport.js";

process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/orken_test";
process.env.OPENAI_API_KEY = "synthetic-test-key";
process.env.ORKEN_LLM_API_KEY = "";
process.env.OPENAI_BASE_URL = "https://gateway.example.invalid/v1";
process.env.OPENAI_ASYNC_REPORTS_ENABLED = "false";
process.env.S3_ACCESS_KEY_ID = "";
process.env.S3_SECRET_ACCESS_KEY = "";
process.env.S3_BUCKET = "";
const uploads = await mkdtemp(join(tmpdir(), "orken-pilot-"));
const photo = join(uploads, "fixture.jpg");
await copyFile(resolve(import.meta.dirname, "../../../frontend/public/assets/ai-face-hero.jpg"), photo);
process.env.LOCAL_UPLOAD_DIR = uploads;
after(async () => { await unlink(photo); await rmdir(uploads); });

const evidence = ["I paint with watercolors and used to write reports for a store."];
const answers = { love: evidence, good_at: [], world_needs: [], paid_for: [] };
const roleIds = ["27-1024.00", "13-1161.00", "15-2051.01", "13-1082.00", "13-1023.00"];
function draft() {
  return {
    summary: "Try a graphic design brief first to test whether painting translates into client work. Finish the month with a portfolio draft.",
    ikigai: {
      interests: "Painting with watercolors.",
      capabilities: "You mentioned writing reports for a store.",
      value: "Try making event information easier to scan.",
      income: "Ask an exhibition organizer what a paid poster brief would need.",
      intersection: "Test a poster that communicates the exhibition theme and date at a glance."
    },
    roles: roleIds.map((roleId, index) => ({
      roleId, quote: index === 0 ? "I paint with watercolors" : null,
      why: `Connection to the typical task for role ${index + 1}.`,
      firstCheck: `Produce work sample number ${index + 1} before applying.`
    })),
    roleDetails: [
      { roleId: roleIds[0], typicalTask: "Design a legible event poster for an exhibition organizer.", gap: "Check whether working within a client brief is appealing.", tradeoff: "If revisions feel draining, repeated client feedback may make this work less appealing than free painting.", checkOutcome: "A viewer can find the date and topic without help." },
      { roleId: roleIds[1], typicalTask: "Compare three retailers for a team deciding what products to stock.", gap: "Check whether collecting and condensing comparable evidence is engaging.", tradeoff: "If the shops use different product labels, the initial comparison may not hold.", checkOutcome: "A colleague can reproduce one comparison from the source notes." }
    ],
    plan: { roleId: roleIds[0], deliverable: "One annotated poster case study with feedback." },
    risks: [
      { risk: "Choosing training too early", consequence: "The course may not cover actual vacancy requirements.", response: "Compare three vacancy descriptions first." },
      { risk: "Using only your own feedback", consequence: "A brief can look finished but miss the intended audience.", response: "Ask a reviewer to identify one missing criterion." }
    ],
    weeks: ["Vacancy notes", "A first design draft", "Revised work sample", "A submission package"].map((outcome, index) => ({
      actions: [{ task: `Complete action number ${index + 1}.`, minutes: 25 }],
      reason: "Check the assumptions before investing more time.", outcome
    })),
    final_insight: "Continue only if the work sample meets two requirements from the listings."
  };
}

function premiumFixture() {
  const legacy = draft();
  const value = { ...legacy, roles: legacy.roles.map(({ quote: _quote, ...role }) => role) };
  for (const [index, role] of value.roles.entries()) {
    role.why += " Look for an equivalent assignment in a vacancy and compare what the team expects to see. Ask a practitioner how that requirement shows up during a normal week.";
    role.firstCheck += " Use a public example for the exercise and ask a reviewer to point out the clearest decision it supports.";
    if (index >= 2) value.roleDetails.push({
      roleId: role.roleId,
      typicalTask: `Deliver the output required for sample ${index + 1} and explain the choice to the team.`,
      gap: `Check whether you can reproduce the process for sample ${index + 1} without help.`,
      tradeoff: `If the inputs for sample ${index + 1} arrive late, there may not be time to verify the result before the deadline.`,
      checkOutcome: `A reviewer can identify the decision supported by sample ${index + 1}.`
    });
  }
  value.roles[4].why += " Keep a note of anything the exercise does not cover so that you can check it separately.";
  value.roleDetails[4].typicalTask += " Add a short note explaining the alternatives considered and the effect that a different choice would have on the delivery date.";
  return value;
}

async function reportProvider() {
  const { getOpenAiClient } = await import("./openaiClient.js");
  const client = getOpenAiClient();
  assert.ok(client);
  return client as unknown as { fetch: typeof fetch };
}

test("V4 keeps longer prose and publishes full detail for all five roles without changing stored V4 revision 3", () => {
  const value = premiumFixture();
  value.final_insight = "If you can explain each decision in the sample and a reviewer can follow the same steps without your help, try a real brief. Otherwise, write down the hardest step, revise that part of the exercise, and ask the same reviewer to check what changed next week.";
  value.weeks.forEach(week => { week.outcome += " Write down what you attempted, which constraints you could confirm, and the decision that the exercise supports. Keep the notes with the work sample so that another person can read them and repeat the exercise without asking you to explain each step."; });
  const parsed = parseAlmaJobDraft(value, evidence, "en", 4);
  assert.equal(parsed.promptRevision, 6);
  assert.equal(parsed.final_insight, value.final_insight);
  assert.ok(parsed.career_action.length > 800);
  assert.equal(parsed.roles[4].why, value.roles[4].why);
  assert.equal(parsed.roles[4].firstCheck, value.roles[4].firstCheck);
  assert.equal(parsed.roleDetails?.[4].typicalTask, value.roleDetails[4].typicalTask);
  assert.deepEqual(parsed.roleDetails?.map(role => role.roleId), roleIds);
  assert.ok(parsed.roles.every(role => role.quote === null));
  assert.deepEqual(readAlmaJobReport(parsed, 4), parsed);
  const savedFiveRoleReport = {
    ...parseAlmaJobDraft(premiumFixture(), evidence, "en", 4), promptRevision: 5,
    roles: parsed.roles.map(role => ({ ...role, quote: draft().roles.find(item => item.roleId === role.roleId)!.quote }))
  };
  assert.deepEqual(readAlmaJobReport(savedFiveRoleReport, 4), savedFiveRoleReport);

  const saved = { ...parseAlmaJobDraft(draft(), evidence, "en"), formatVersion: 4 as const };
  assert.deepEqual(readAlmaJobReport(saved, 4), saved);
  assert.equal(readAlmaJobReport({ ...saved, promptRevision: 4 }, 4), null);
  assert.throws(() => parseAlmaJobDraft({ ...value, roleDetails: value.roleDetails.slice(0, 2) }, evidence, "en", 4));
  assert.throws(() => parseAlmaJobDraft({ ...value, roleDetails: [...value.roleDetails].reverse() }, evidence, "en", 4));
  for (const bad of [
    { ...value.roles[4], quote: "Not present in the input" },
    { ...value.roles[4], why: value.roles[4].why + " It is a 99 percent match." },
    { ...value.roles[4], why: value.roles[0].why },
  ]) assert.throws(() => parseAlmaJobDraft({ ...value, roles: [...value.roles.slice(0, 4), bad] }, evidence, "en", 4));
});

test("pilot publishes exactly five canonical roles, four complete weeks, and only supported quotes", () => {
  const parsed = parseAlmaJobDraft(draft(), evidence, "en");
  assert.equal(parsed.formatVersion, 3);
  assert.equal(parsed.promptRevision, 3);
  assert.equal(parsed.roles.length, 5);
  assert.equal(parsed.roles[0].title, "Graphic Designer");
  assert.equal(parsed.roles[0].quote, "I paint with watercolors");
  assert.equal(parsed.roles[1].quote, null);
  assert.equal(parsed.weeks.length, 4);
  assert.deepEqual(parsed.roleDetails?.map(role => role.roleId), roleIds.slice(0, 2));
  assert.equal(parsed.plan?.roleId, parsed.roles[0].roleId);
  assert.equal(parsed.ikigai.interests, "Painting with watercolors.");
  assert.deepEqual(readAlmaJobReport(parsed), parsed);
  assert.equal(parseAlmaJobDraft(draft(), evidence, "ru").roles[0].title, "Графический дизайнер");
  assert.match(buildAlmaJobMessages("ru", evidence).systemPrompt, /in Russian/);
  assert.doesNotMatch(JSON.stringify(parsed), /match|sourceUrl|onetonline|%/i);
  assert.equal(readAlmaJobReport({ ...parsed, profession: "Invented title" }), null);
  assert.throws(() => parseAlmaJobDraft(draft(), [], "en"), /quote/);
  const value = draft();
  for (const bad of [
    { ...value, roles: value.roles.slice(0, 4) },
    { ...value, roles: [value.roles[1], ...value.roles.slice(1)] },
    { ...value, roles: [{ ...value.roles[0], roleId: "made-up", title: "Made up" }, ...value.roles.slice(1)] },
    { ...value, roles: [{ ...value.roles[0], why: "A 91 percent match." }, ...value.roles.slice(1)] },
    { ...value, weeks: value.weeks.slice(1) },
    { ...value, final_insight: "Long conclusion. ".repeat(20) },
    { ...value, plan: { ...value.plan, roleId: roleIds[1] } },
    { ...value, roleDetails: [value.roleDetails[0], { ...value.roleDetails[1], roleId: roleIds[2] }] },
    { ...value, roleDetails: [{ ...value.roleDetails[0], tradeoff: undefined }, value.roleDetails[1]] },
    { ...value, roleDetails: [value.roleDetails[0], { ...value.roleDetails[1], tradeoff: value.roleDetails[0].tradeoff }] },
    { ...value, roleDetails: value.roleDetails.slice(0, 1) },
    { ...value, roles: [...value.roles.slice(0, 4), { ...value.roles[4], why: "A".repeat(166) }] },
    { ...value, ikigai: { ...value.ikigai, value: "" } },
    { ...value, recording: { loudnessRangeDb: 31 } },
    { ...value, risks: [{ ...value.risks[0], response: "Visit https://example.test" }, value.risks[1]] },
  ]) assert.throws(() => parseAlmaJobDraft(bad, evidence, "en"));
  const exploratory = { ...value, roles: value.roles.map(role => ({ ...role, quote: null })) };
  assert.ok(parseAlmaJobDraft(exploratory, [], "en").roles.every(role => role.quote === null));
  const { roleDetails, plan, ...legacy } = parsed;
  assert.ok(readAlmaJobReport({ ...legacy, promptRevision: 1 }));
  assert.equal(readAlmaJobReport(legacy), null);
  const previous = { ...parsed, roleDetails: roleDetails?.map(({ tradeoff: _tradeoff, ...detail }) => detail) };
  assert.ok(readAlmaJobReport({ ...previous, promptRevision: 2 }));
  assert.equal(readAlmaJobReport(previous), null);
});

test("pilot portrait accepts only visible characteristics, not person-level judgments", () => {
  const observation = { framing: "head_and_shoulders", lighting: "shadow", visibility: "clear" };
  assert.deepEqual(readAlmaJobPortrait(observation), observation);
  assert.equal(readAlmaJobPortrait({ ...observation, emotion: "confidence" }), null);
  assert.equal(readAlmaJobPortrait({ ...observation, lighting: "trustworthy" }), null);
  assert.equal(readAlmaJobPortrait({ framing: null, lighting: null, visibility: null }), null);
});

test("V4 uses visible activity cues and measured speech without requiring a quote", () => {
  const photo = { framing: null, lighting: "shadow", visibility: "clear", careerCues: ["art_materials", "art_materials"] };
  assert.equal(readAlmaJobPortrait(photo), null);
  assert.equal(readAlmaJobPortrait({ ...photo, careerCues: ["looks_like_a_manager"] }, true), null);
  assert.equal(readAlmaJobPortrait({ framing: null, lighting: null, visibility: null, careerCues: [] }, true), null);
  const portrait = readAlmaJobPortrait(photo, true)!;
  assert.deepEqual(portrait.careerCues, ["art_materials"]);
  const recording = { medianPauseMs: 650 };
  const messages = buildAlmaJobMessages("ru", evidence, 4, { recording, portrait });
  const payload = JSON.parse(messages.userContent);
  assert.deepEqual(payload.statements, evidence);
  assert.deepEqual(payload.recording, recording);
  assert.deepEqual(payload.portrait, portrait);
  assert.match(messages.systemPrompt, /Never quote, transcribe, or paraphrase/);
  assert.match(messages.systemPrompt, /Ignore face shape, expression, framing and lighting when choosing roles/);
  assert.doesNotMatch(messages.systemPrompt, /Set quote to an exact contiguous excerpt/);
  assert.equal(JSON.parse(buildAlmaJobMessages("ru", evidence, 3, { recording, portrait }).userContent).portrait, undefined);
  assert.ok(parseAlmaJobDraft(premiumFixture(), [], "ru", 4));
});

test("classic V1 adds only the three structured sections, preserves stored reports and falls back on a provider failure", async t => {
  const { prisma } = await import("../lib/prisma.js");
  const { generateOpenAiFreeReport, generateOpenAiPremiumReport, generateOpenAiReport, readPremiumReport } = await import("./aiReport.js");
  const { buildFallbackReport, buildFallbackFreeReport } = await import("./report.js");
  const original = prisma.promptTemplate.findFirst;
  prisma.promptTemplate.findFirst = t.mock.fn(async () => null) as unknown as typeof original;
  t.after(() => { prisma.promptTemplate.findFirst = original; });
  const legacy = readPremiumReport(buildFallbackReport(answers, "en"), "en", 1);
  assert.ok(legacy && "top_roles" in legacy);
  const fallback = { ...legacy, ...buildFallbackFreeReport(legacy, "en") };
  const { roles, roleDetails, weeks, risks, plan } = premiumFixture();
  const calls: string[] = [];
  let rejectSynthesis = false;
  t.mock.method(await reportProvider(), "fetch", async (url: string, options: RequestInit) => {
    const request = new Request(url, options);
    assert.equal(new URL(request.url).hostname, "gateway.example.invalid");
    const body = await request.json() as { messages: unknown; model: string };
    const content = JSON.stringify(body.messages);
    const synthesis = content.includes("ikigai_full_classic_synthesis");
    calls.push(synthesis ? "structured" : content.includes("ikigai_full_directions") ? "legacy" : "other");
    if (synthesis && rejectSynthesis) return Response.json({ error: "Synthetic provider failure" }, { status: 400 });
    const data = synthesis
      ? { ikigai_zones: fallback.ikigai_zones, final_insight: fallback.final_insight, classic_career: { roles, roleDetails, weeks, risks, plan } }
      : { ...fallback, top_roles: roleIds.map(name => ({ ...legacy.top_roles[0], name })) };
    return Response.json({ id: "synthetic", object: "chat.completion", created: 1, model: body.model,
      choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(data) }, finish_reason: "stop" }] });
  });
  const context = { analysisId: "classic-sections-test", locale: "en", answers, mediaAssets: [], reportFormatVersion: 1 as const, enhanceClassic: true, structuredClassicCareer: true };
  const result = await generateOpenAiReport(context);
  assert.ok(result?.report.classic_career);
  assert.notEqual(result.model, "gpt-6-luna");
  assert.deepEqual(result.report.classic_career.roles.map(role => role.roleId), roleIds);
  assert.deepEqual(result.report.classic_career.risks, risks);
  assert.deepEqual(result.report.classic_career.weeks, weeks);
  assert.equal(result.report.top_roles[0].name, "Graphic Designer");
  assert.ok(result.report.top_roles.every(role => role.match === 0 && role.sourceUrl));
  assert.ok(result.report.voice_analysis && result.report.face_analysis && result.report.ikigai_zones);
  assert.equal(result.report.career_path, undefined);
  assert.equal("formatVersion" in result.report, false);
  const stored = readPremiumReport(result.report, "en", 1);
  assert.ok(stored && "top_roles" in stored);
  assert.deepEqual(stored.classic_career, result.report.classic_career);
  assert.ok(!("classic_career" in readPremiumReport(legacy, "en", 1)!));
  assert.equal(calls.filter(kind => kind === "structured").length, 1);
  assert.ok(!calls.includes("legacy"));

  rejectSynthesis = true;
  const recovered = await generateOpenAiReport({ ...context, analysisId: "classic-fallback-test" });
  assert.ok(recovered?.report.top_roles.length === 5);
  assert.equal(recovered.report.classic_career, undefined);
  assert.ok(calls.includes("legacy"));

  const { env } = await import("../env.js");
  const previousAsync = env.OPENAI_ASYNC_REPORTS_ENABLED;
  env.OPENAI_ASYNC_REPORTS_ENABLED = true;
  t.after(() => { env.OPENAI_ASYNC_REPORTS_ENABLED = previousAsync; });
  const jobs = new Map<string, unknown>();
  const queued: string[] = [];
  let testModelFallbacks = false;
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    const request = new Request(url, options);
    const endpoint = new URL(request.url);
    assert.equal(endpoint.hostname, "gateway.example.invalid");
    if (request.method === "GET") {
      const job = jobs.get(endpoint.pathname.split("/").at(-1)!);
      assert.ok(job);
      return Response.json({ status: "succeeded", response: job });
    }
    assert.match(endpoint.pathname, /\/chat\/completions\/async$/);
    const body = await request.json() as { messages: unknown; model: string; reasoning_effort?: string; max_completion_tokens?: number };
    const content = JSON.stringify(body.messages);
    const kind = content.includes("You repair report-generation JSON") ? "repair"
      : content.includes("ikigai_full_classic_synthesis") ? "directions"
        : content.includes("ikigai_full_diagnostics") ? "diagnostics" : "free";
    if (!testModelFallbacks) assert.equal(body.model, "gpt-6-luna");
    if (body.model === "gpt-6-luna") {
      assert.equal(body.reasoning_effort, "none");
      assert.ok(body.max_completion_tokens);
      for (const legacyParameter of ["max_tokens", "temperature", "thinking"]) assert.ok(!(legacyParameter in body));
    }
    queued.push(kind);
    if (kind === "repair") assert.match(request.headers.get("idempotency-key")!, /classic_synthesis_repair_1/);
    const data = kind === "repair"
      ? { ikigai_zones: fallback.ikigai_zones, final_insight: fallback.final_insight, classic_career: { roles, roleDetails, weeks, risks, plan } }
      : kind === "directions" ? {} : fallback;
    const jobId = `synthetic-${queued.length}`;
    const responseModel = testModelFallbacks && body.model === "MiniMax-M3"
      ? kind === "free" ? "gpt-6-luna" : kind === "diagnostics" ? "unapproved-model" : body.model
      : body.model;
    jobs.set(jobId, { id: jobId, object: "chat.completion", created: 1, model: responseModel,
      choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(data) }, finish_reason: "stop" }] });
    return Response.json({ job_id: jobId });
  });
  const syncCalls = calls.length;
  const queuedReport = await generateOpenAiReport({ ...context, analysisId: "classic-async-test", reportModel: "gpt-6-luna" });
  assert.ok(queuedReport?.report.classic_career);
  assert.equal(queuedReport.model, "gpt-6-luna");
  assert.deepEqual(queued, ["free", "diagnostics", "directions", "repair"]);
  assert.equal(calls.length, syncCalls);

  testModelFallbacks = true;
  queued.length = 0;
  const withFallback = await generateOpenAiReport({ ...context, analysisId: "classic-fallback-model-test", reportModel: "MiniMax-M3" });
  assert.ok(withFallback?.report.classic_career);
  assert.equal(withFallback.model, "gpt-6-luna + MiniMax-M3");
  assert.deepEqual(queued, ["free", "diagnostics", "diagnostics", "directions", "repair"]);
  const free = withFallback.telemetry.find(part => part.part === "free");
  const diagnostics = withFallback.telemetry.find(part => part.part === "full_diagnostics");
  assert.equal(free?.requestedModel, "MiniMax-M3");
  assert.equal(free?.responseModel, "gpt-6-luna");
  assert.equal(diagnostics?.initialModel, "MiniMax-M3");
  assert.equal(diagnostics?.requestedModel, "gpt-6-luna");
  assert.equal(diagnostics?.responseModel, "gpt-6-luna");

  testModelFallbacks = false;
  queued.length = 0;
  const deferredContext = { ...context, analysisId: "classic-deferred-test", reportModel: "gpt-6-luna" as const };
  const publishedFree = await generateOpenAiFreeReport(deferredContext);
  assert.ok(publishedFree?.report.summary);
  assert.deepEqual(queued, ["free"]);
  queued.length = 0;
  const unlocked = await generateOpenAiPremiumReport({ ...deferredContext, audioEvidence: publishedFree.audioEvidence }, publishedFree);
  assert.ok(unlocked && "top_roles" in unlocked.report && unlocked.report.classic_career);
  assert.deepEqual(unlocked.reportFree, publishedFree.report);
  assert.deepEqual(queued, ["diagnostics", "directions", "repair"]);
});

test("pilot audio only exposes measured, usable recording values", () => {
  const acoustics = { speechSeconds: 21, pauses: { status: "usable", medianMs: 650 },
    pitch: { status: "limited", rangeSemitones: 2 },
    loudness: { status: "usable", rangeDb: 4.7 } } as AudioSignalAnalysis;
  assert.deepEqual(almaJobRecording(acoustics), { medianPauseMs: 650, loudnessRangeDb: 4.7 });
  const pace = { quality: "good" as const, speechRateWpm: 124 };
  assert.equal(almaJobRecording(acoustics, pace)?.speechRateWpm, 124);
  assert.equal(almaJobRecording({ ...acoustics, speechSeconds: 6 }, pace)?.speechRateWpm, undefined);
  assert.equal(almaJobRecording(acoustics, { ...pace, quality: "weak" })?.speechRateWpm, undefined);
  assert.equal(almaJobRecording(acoustics, { ...pace, speechRateWpm: 601 })?.speechRateWpm, undefined);
  assert.equal(almaJobRecording(null, pace), undefined);
  assert.equal(almaJobRecording(undefined), undefined);
  assert.equal(almaJobRecording({
    ...acoustics, pauses: { ...acoustics.pauses, medianMs: null }, loudness: { ...acoustics.loudness, status: "unavailable" }
  }), undefined);
});

test("V3: a matching campaign or verified admin is required, and V1/V2 remain available", async t => {
  const { createAdminSessionToken } = await import("../lib/auth.js");
  const { prisma } = await import("../lib/prisma.js");
  const { resolveNewReportFormat } = await import("./reportFormat.js");
  const { env } = await import("../env.js");
  const previous = env.ALMA_JOB_PUBLIC_PILOT_ENABLED;
  env.ALMA_JOB_PUBLIC_PILOT_ENABLED = false;
  t.after(() => { env.ALMA_JOB_PUBLIC_PILOT_ENABLED = previous; });
  const original = prisma.appSetting.findUnique;
  const settings = new Map<string, string>([[REPORT_FORMAT_SETTING, "classic"]]);
  prisma.appSetting.findUnique = t.mock.fn(async (input: { where: { key: string } }) =>
    settings.has(input.where.key) ? { value: settings.get(input.where.key) } : null) as unknown as typeof original;
  t.after(() => { prisma.appSetting.findUnique = original; });
  assert.equal(await resolveNewReportFormat(undefined, { referralCode: "ALMA-JOB" }), 1);
  settings.set(ALMA_JOB_PILOT_SETTING, "ALMA-JOB");
  assert.equal(await resolveNewReportFormat(undefined, { referralCode: "ALMA-JOB" }), 1);
  const token = await createAdminSessionToken();
  assert.equal(await resolveNewReportFormat(token, { preview: "alma-job" }), 3);
  env.ALMA_JOB_PUBLIC_PILOT_ENABLED = true;
  assert.equal(await resolveNewReportFormat(undefined, { referralCode: " alma-job " }), 3);
  assert.equal(await resolveNewReportFormat(undefined, { referralCode: "ALMA-JOB-OTHER" }), 1);
  assert.equal(await resolveNewReportFormat(undefined, { preview: "alma-job" }), 1);
  assert.equal(await resolveNewReportFormat("invalid", { preview: "alma-job" }), 1);
  settings.set(ALMA_JOB_PILOT_SETTING, "");
  settings.set(REPORT_FORMAT_SETTING, "career");
  assert.equal(await resolveNewReportFormat(undefined, { referralCode: "ALMA-JOB" }), 2);
  settings.set(REPORT_FORMAT_SETTING, "premium");
  assert.equal(await resolveNewReportFormat(undefined), 4);
  assert.equal(await resolveNewReportFormat("invalid", { preview: "alma-job" }), 4);
  assert.equal(await resolveNewReportFormat(token, { preview: "alma-job" }), 3);
  settings.set(ALMA_JOB_PILOT_SETTING, "ALMA-JOB");
  assert.equal(await resolveNewReportFormat(undefined, { referralCode: "alma-job" }), 3);
  env.ALMA_JOB_PUBLIC_PILOT_ENABLED = false;
  assert.equal(await resolveNewReportFormat(undefined, { referralCode: "alma-job" }), 4);
});

test("V3 isolates portrait evidence from career generation and tolerates a failed observation", async t => {
  const { prisma } = await import("../lib/prisma.js");
  const { generateOpenAiReport, readPremiumReport } = await import("./aiReport.js");
  const { buildFallbackReport, buildFallbackFreeReport } = await import("./report.js");
  const original = prisma.promptTemplate.findFirst;
  prisma.promptTemplate.findFirst = t.mock.fn(async () => null) as unknown as typeof original;
  t.after(() => { prisma.promptTemplate.findFirst = original; });
  const calls: string[] = [];
  let rejectPortrait = false;
  let expectPremiumPhoto = false;
  t.mock.method(await reportProvider(), "fetch", async (url: string, options: RequestInit) => {
    const request = new Request(url, options);
    assert.equal(new URL(request.url).hostname, "gateway.example.invalid");
    const body = await request.json() as { messages: unknown; model: string };
    const content = JSON.stringify(body.messages);
    const kind = content.includes("orken_premium_v4") ? "premium" : content.includes("orken_alma_job_v3") ? "pilot" : content.includes("ikigai_free_report") ? "free"
      : content.includes("Assess only visible presentation") ? "portrait" : "legacy";
    calls.push(kind);
    if (kind === "pilot" || kind === "premium") assert.doesNotMatch(content, /image_url|data:image/);
    if (kind === "premium") {
      assert.match(content, /ORKEN Premium/);
      if (expectPremiumPhoto) assert.match(content, /art_materials/);
      else assert.doesNotMatch(content, /art_materials/);
    }
    if (kind === "portrait") {
      assert.match(content, /data:image\/jpeg;base64,/);
      assert.ok(!content.includes(evidence[0]));
      if (rejectPortrait) return Response.json({ error: "Synthetic provider failure" }, { status: 500 });
    }
    const payload = kind === "premium" ? premiumFixture() : kind === "pilot" ? draft() : kind === "portrait" ? {
      framing: "tight", lighting: "shadow", visibility: "clear",
      ...(content.includes("careerCues") ? { careerCues: ["art_materials"] } : {})
    }
      : buildFallbackFreeReport(buildFallbackReport(answers, "en"), "en");
    return Response.json({ id: "synthetic", object: "chat.completion", created: 1, model: body.model,
      choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(payload) }, finish_reason: "stop" }] });
  });
  const generated = await generateOpenAiReport({ analysisId: "pilot-fixture", locale: "en", answers, mediaAssets: [], reportFormatVersion: 3 });
  assert.ok(generated && "formatVersion" in generated.report);
  assert.deepEqual(calls.sort(), ["free", "pilot"]);
  assert.deepEqual(readPremiumReport(generated.report, "en", 3), generated.report);
  assert.equal(readPremiumReport({}, "en", 3), null);
  assert.ok(readPremiumReport({}, "en", 1));
  const context = { analysisId: "pilot-with-photo", locale: "en", answers,
    mediaAssets: [{ id: "fixture", type: "PHOTO", key: "fixture.jpg", status: "VERIFIED", mimeType: "image/jpeg" } as any],
    reportFormatVersion: 3 };
  calls.length = 0;
  const withPhoto = await generateOpenAiReport(context);
  assert.ok(withPhoto && "formatVersion" in withPhoto.report);
  assert.deepEqual(calls.sort(), ["free", "pilot", "portrait"]);
  assert.equal(withPhoto.report.portrait?.framing, "tight");
  assert.deepEqual(readPremiumReport(withPhoto.report, "en", 3), withPhoto.report);
  rejectPortrait = true;
  const partial = await generateOpenAiReport(context);
  assert.ok(partial && "formatVersion" in partial.report);
  assert.equal(partial.report.portrait, undefined);
  assert.equal(partial.report.roles.length, 5);
  calls.length = 0;
  const premium = await generateOpenAiReport({ ...context, analysisId: "premium-fixture", reportFormatVersion: 4 });
  assert.ok(premium && "formatVersion" in premium.report);
  assert.equal(premium.report.formatVersion, 4);
  assert.equal(premium.report.promptRevision, 6);
  assert.equal(premium.report.portrait, undefined);
  assert.deepEqual(premium.report.roleDetails?.map(role => role.roleId), roleIds);
  assert.deepEqual(calls.sort(), ["free", "portrait", "premium"]);
  assert.equal(premium.report.roles.length, 5);
  assert.ok(premium.report.roles.every(role => role.why && role.firstCheck));
  assert.equal(premium.report.risks.length, 2);
  assert.equal(premium.report.weeks.length, 4);
  assert.deepEqual(readPremiumReport(premium.report, "en", 4), premium.report);
  assert.equal(readPremiumReport(premium.report, "en", 3), null);
  assert.equal(readPremiumReport(generated.report, "en", 4), null);
  assert.equal(readPremiumReport(premium.report, "en", 1), null);
  rejectPortrait = false;
  expectPremiumPhoto = true;
  calls.length = 0;
  const premiumWithPhoto = await generateOpenAiReport({ ...context, analysisId: "premium-fixture-photo", reportFormatVersion: 4 });
  assert.ok(premiumWithPhoto && "formatVersion" in premiumWithPhoto.report);
  assert.deepEqual(premiumWithPhoto.report.portrait?.careerCues, ["art_materials"]);
  assert.deepEqual(readPremiumReport(premiumWithPhoto.report, "en", 4), premiumWithPhoto.report);
  assert.ok(calls.indexOf("portrait") < calls.indexOf("premium"));
});
