import assert from "node:assert/strict";
import test from "node:test";
import { assertClassicDiagnosticResponseModel, GPT_6_LUNA, MINIMAX_M3, selectClassicDiagnosticModel } from "./reportModel.js";

test("Approved models activate only for classic diagnostics created at or after the configured cutoff", () => {
  const activeFrom = "2026-12-14T16:00:00.000Z";
  const createdAt = new Date(activeFrom);
  for (const model of [GPT_6_LUNA, MINIMAX_M3]) {
    const setting = { model, activeFrom };
    assert.equal(selectClassicDiagnosticModel({ reportFormatVersion: 1, createdAt }, setting), model);
    assert.equal(selectClassicDiagnosticModel({ reportFormatVersion: 1, createdAt: new Date(createdAt.getTime() - 1) }, setting), undefined);
    for (const reportFormatVersion of [2, 3, 4]) {
      assert.equal(selectClassicDiagnosticModel({ reportFormatVersion, createdAt }, setting), undefined);
    }
  }
  for (const invalid of [undefined, null, MINIMAX_M3, { model: MINIMAX_M3, activeFrom: "yesterday" }, { model: "not-an-approved-model", activeFrom }]) {
    assert.equal(selectClassicDiagnosticModel({ reportFormatVersion: 1, createdAt }, invalid), undefined);
  }
});

test("Explicit model overrides reject substitutions or missing gateway model metadata", () => {
  assert.doesNotThrow(() => assertClassicDiagnosticResponseModel(MINIMAX_M3, MINIMAX_M3));
  assert.doesNotThrow(() => assertClassicDiagnosticResponseModel(GPT_6_LUNA, "gpt-6-luna-2026-12-01"));
  assert.throws(() => assertClassicDiagnosticResponseModel(GPT_6_LUNA, MINIMAX_M3), /requested GPT-6 Luna/);
  for (const actual of [GPT_6_LUNA, "MiniMax-M3.1-Flash", undefined]) {
    assert.throws(() => assertClassicDiagnosticResponseModel(MINIMAX_M3, actual), /requested MiniMax-M3/);
  }
  assert.doesNotThrow(() => assertClassicDiagnosticResponseModel("gpt-4o-mini", undefined));
});
