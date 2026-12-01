import assert from "node:assert/strict";
import test from "node:test";
import { allowSampleReport, publicReportFailureMessage, resolveAnalysisProgress } from "./analysisProgress.js";

test("production never publishes a sample report, even with legacy flags enabled", () => {
  assert.equal(allowSampleReport("production", true, true), false);
  assert.equal(allowSampleReport("development", false, false), false);
  assert.equal(allowSampleReport("development", true, false), true);
  assert.equal(allowSampleReport("test", false, true), true);
});

test("analysis polling reports persisted worker progress instead of a fixed 55 percent", () => {
  assert.equal(resolveAnalysisProgress("PROCESSING", 96), 96);
  assert.equal(resolveAnalysisProgress("PROCESSING", null), 5);
  assert.equal(resolveAnalysisProgress("PROCESSING", 24), 24);
  assert.equal(resolveAnalysisProgress("PROCESSING", 120), 99);
});

test("terminal analysis states always finish the progress indicator", () => {
  assert.equal(resolveAnalysisProgress("DONE", 55), 100);
  assert.equal(resolveAnalysisProgress("FAILED", 55), 100);
});

test("public report failure does not expose provider or validation details", () => {
  const message = publicReportFailureMessage("ru");
  assert.match(message, /Не удалось сформировать отчёт/);
  assert.doesNotMatch(message, /Zod|top_roles|OpenAI/i);
});
