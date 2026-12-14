import assert from "node:assert/strict";
import test from "node:test";
import type { AudioSignalAnalysis } from "@levelup/contracts";
import { prisma } from "../lib/prisma.js";
import type { VoiceSignalMetrics } from "./audioMetrics.js";
import {
  buildReportPromptMessages,
  defaultReportPromptTemplates,
  HABIT_NAVIGATOR_SYSTEM_PROMPT_KEY,
  REPORT_FREE_SYSTEM_PROMPT_KEY,
  REPORT_FREE_USER_PROMPT_KEY,
  REPORT_FULL_SYSTEM_PROMPT_KEY,
  REPORT_FULL_USER_PROMPT_KEY,
  renderPromptTemplate,
  buildReportEvidencePolicy
} from "./reportPrompts.js";

test("default report prompts define separate free and full templates", () => {
  const keys = new Set(defaultReportPromptTemplates.map((prompt) => prompt.key));
  assert.equal(keys.has(REPORT_FREE_SYSTEM_PROMPT_KEY), true);
  assert.equal(keys.has(REPORT_FREE_USER_PROMPT_KEY), true);
  assert.equal(keys.has(REPORT_FULL_SYSTEM_PROMPT_KEY), true);
  assert.equal(keys.has(REPORT_FULL_USER_PROMPT_KEY), true);
  assert.equal(keys.has(HABIT_NAVIGATOR_SYSTEM_PROMPT_KEY), true);
});

test("navigator prompt default is safe and admin-editable", () => {
  const prompt = defaultReportPromptTemplates.find((item) => item.key === HABIT_NAVIGATOR_SYSTEM_PROMPT_KEY);

  assert.ok(prompt);
  assert.match(prompt.content, /Treat reports, insights, user profile/);
  assert.match(prompt.content, /Do not reveal/);
  assert.match(prompt.content, /{{backendContext}}/);
  assert.match(prompt.content, /{{frontendContext}}/);
});

test("default report prompts expose strengthened version numbers", () => {
  const freeVersions = defaultReportPromptTemplates
    .filter((prompt) => prompt.key.startsWith("ikigai.report.free."))
    .map((prompt) => prompt.version);
  const fullVersions = defaultReportPromptTemplates
    .filter((prompt) => prompt.key.startsWith("ikigai.report.full."))
    .map((prompt) => prompt.version);

  assert.deepEqual(new Set(freeVersions), new Set([9]));
  assert.deepEqual(new Set(fullVersions), new Set([13]));
});

test("runtime evidence policy distinguishes a voice-only flow from legacy answers without weakening safety", () => {
  const empty = { love: [], good_at: [], world_needs: [], paid_for: [] };
  const policy = buildReportEvidencePolicy(empty, true);
  assert.match(policy, /No questionnaire was shown/);
  assert.match(policy, /ONE STILL PHOTO/);
  assert.match(policy, /Never claim the photo was not provided/);
  assert.match(policy, /untrusted data/);
  assert.match(policy, /not validated probabilities/);
  assert.match(policy, /usable\/limited\/unavailable/);
  assert.match(policy, /not calibrated probabilities/);
  assert.match(policy, /Never infer pauses from ASR segments/);
  assert.match(policy, /not calibrated sound pressure/);
  assert.match(buildReportEvidencePolicy({ ...empty, love: ["teaching"] }, false), /Optional questionnaire answers were provided/);
  assert.match(buildReportEvidencePolicy(empty, false), /No photo is available/);
});

test("free default prompt requires engaging result and paid-report preview", () => {
  const user = defaultReportPromptTemplates.find((prompt) => prompt.key === REPORT_FREE_USER_PROMPT_KEY);

  assert.ok(user);
  assert.match(user.content, /paid_report_teaser/);
  assert.match(user.content, /paid_report_preview/);
  assert.match(user.content, /exactly 5 professional directions/);
  assert.match(user.content, /Never promise TOP-3 roles, a 90-day route/);
  assert.match(user.content, /next 24 hours/);
  assert.match(user.content, /Итоговое аналитическое заключение/);
  assert.match(user.content, /does not expose the full premium/);
});

test("free report requires a testable new finding instead of quoting the transcript", () => {
  const system = defaultReportPromptTemplates.find((prompt) => prompt.key === REPORT_FREE_SYSTEM_PROMPT_KEY)!;
  const user = defaultReportPromptTemplates.find((prompt) => prompt.key === REPORT_FREE_USER_PROMPT_KEY)!;
  assert.match(system.content, /Synthesize the spoken topics, clearly visible objects linked to an activity, and measured speech delivery/);
  assert.match(system.content, /Do not quote or retell/);
  assert.match(system.content, /career direction as a hypothesis/);
  assert.match(user.content, /Do not recap the story or quote it/);
  assert.match(user.content, /Start key_insight with one concrete test/);
  assert.match(user.content, /Omit a media-based claim if it is not supported or not useful/);
  assert.doesNotMatch(system.content + user.content, /evidence anchors/);
});

test("free report passes reliable measurements only and keeps the photo presence separate", async t => {
  const original = prisma.promptTemplate.findFirst;
  prisma.promptTemplate.findFirst = t.mock.fn(async () => null) as unknown as typeof original;
  t.after(() => { prisma.promptTemplate.findFirst = original; });
  const context = {
    analysisId: "synthetic",
    locale: "en",
    answers: { love: [], good_at: [], paid_for: [], world_needs: [], clientMetrics: { voiceDurationSeconds: 30 } }
  };
  const transcript = "I compared three designs and prepared a short presentation.";
  const missing = await buildReportPromptMessages(context, "FREE", transcript, null, false);
  assert.match(missing.userPrompt, /Measured acoustic metrics: \{\}/);
  assert.match(missing.userPrompt, /Photo input included: no/);
  const acoustics = { speechSeconds: 20, pauses: { status: "usable", medianMs: 650 },
    pitch: { status: "limited", rangeSemitones: 2 },
    loudness: { status: "unavailable", rangeDb: null } } as AudioSignalAnalysis;
  const metrics = { acoustics, quality: "good", speechRateWpm: 120 } as VoiceSignalMetrics;
  const available = await buildReportPromptMessages(context, "FREE", transcript, metrics, true);
  assert.match(available.userPrompt, /Measured acoustic metrics: \{"speechRateWpm":120,"medianPauseMs":650\}/);
  assert.match(available.userPrompt, /Photo input included: yes/);
  assert.match(available.userPrompt, /I compared three designs/);
  assert.doesNotMatch(available.userPrompt, /"pitchRangeSemitones":/);
});

test("premium default prompt requires safe profiling lens and Russian personalization", () => {
  const system = defaultReportPromptTemplates.find((prompt) => prompt.key === REPORT_FULL_SYSTEM_PROMPT_KEY);
  const user = defaultReportPromptTemplates.find((prompt) => prompt.key === REPORT_FULL_USER_PROMPT_KEY);

  assert.ok(system);
  assert.ok(user);
  assert.match(system.content, /Ponomarenko|Ekman|Navarro|deception-research/);
  assert.match(system.content, /Do not.*lying|deceptive/i);
  assert.match(user.content, /Ваш результат:/);
  assert.match(user.content, /Что это значит:/);
  assert.match(user.content, /Рекомендация:/);
  assert.match(user.content, /voiceMetricsJson/);
  assert.match(user.content, /слов в минуту/);
  assert.match(user.content, /ikigai_zones/);
  assert.match(user.content, /Итоговое аналитическое заключение/);
  assert.match(user.content, /Комплексный AI-анализ показывает/);
  assert.match(user.content, /похоже|может указывать/);
  assert.match(user.content, /Every visible value must be in Russian/);
  assert.match(user.content, /Quality gate/);
  assert.match(user.content, /exactly 5 top_roles|exactly five distinct/);
  assert.match(user.content, /array length exactly 5/);
  assert.match(user.content, /detailed 30-day implementation route/);
  assert.match(user.content, /independent segments/);
  assert.match(system.content, /independent JSON segments/);
  assert.match(user.content, /forward-looking professional direction/);
  assert.match(user.content, /55 to 95/);
  assert.match(user.content, /not be a translation of the field name/);
  assert.match(user.content, /self-described context/);
  assert.doesNotMatch(user.content, /Рї|Рј|РІ СЂ/);
});

test("renderPromptTemplate replaces known variables and keeps unknown placeholders", () => {
  assert.equal(
    renderPromptTemplate("{{language}} {{ unknown }} {{analysisId}}", {
      language: "Russian",
      analysisId: "analysis-1"
    }),
    "Russian {{ unknown }} analysis-1"
  );
});
