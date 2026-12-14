import assert from "node:assert/strict";
import test from "node:test";
import { selectClassicDiagnosticModel } from "./reportModel.js";

test("Luna activates only for classic diagnostics created at or after the configured cutoff", () => {
  const activeFrom = "2026-12-14T16:00:00.000Z";
  const setting = { model: "gpt-6-luna", activeFrom };
  const createdAt = new Date(activeFrom);
  assert.equal(selectClassicDiagnosticModel({ reportFormatVersion: 1, createdAt }, setting), "gpt-6-luna");
  assert.equal(selectClassicDiagnosticModel({ reportFormatVersion: 1, createdAt: new Date(createdAt.getTime() - 1) }, setting), undefined);
  for (const reportFormatVersion of [2, 3, 4]) {
    assert.equal(selectClassicDiagnosticModel({ reportFormatVersion, createdAt }, setting), undefined);
  }
  for (const invalid of [undefined, null, "gpt-6-luna", { ...setting, activeFrom: "yesterday" }, { ...setting, model: "not-an-approved-model" }]) {
    assert.equal(selectClassicDiagnosticModel({ reportFormatVersion: 1, createdAt }, invalid), undefined);
  }
});
