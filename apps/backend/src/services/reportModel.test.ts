import assert from "node:assert/strict";
import test from "node:test";
import { GPT_6_LUNA, MINIMAX_M3, resolveClassicDiagnosticResponseModel, selectClassicDiagnosticModel, withClassicDiagnosticFallback } from "./reportModel.js";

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

test("Gateway can fall back between the two approved models, but cannot substitute another model", () => {
  assert.equal(resolveClassicDiagnosticResponseModel(MINIMAX_M3, MINIMAX_M3), MINIMAX_M3);
  assert.equal(resolveClassicDiagnosticResponseModel(MINIMAX_M3, "gpt-6-luna-2026-12-01"), GPT_6_LUNA);
  assert.equal(resolveClassicDiagnosticResponseModel(GPT_6_LUNA, MINIMAX_M3), MINIMAX_M3);
  for (const actual of ["gpt-4o-mini", "MiniMax-M3.1-Flash", undefined]) {
    assert.throws(() => resolveClassicDiagnosticResponseModel(MINIMAX_M3, actual), /approved classic diagnostic model/);
  }
  assert.equal(resolveClassicDiagnosticResponseModel("gpt-4o-mini", undefined), undefined);
});

test("Explicit fallback runs once and does not retry gateway-wide limits or in-flight jobs", async () => {
  const requested: unknown[] = [];
  assert.equal(await withClassicDiagnosticFallback(MINIMAX_M3, async model => {
    requested.push(model);
    if (model === MINIMAX_M3) throw new Error("OpenAI-compatible async completion failed with 503");
    return model;
  }), GPT_6_LUNA);
  assert.deepEqual(requested, [MINIMAX_M3, GPT_6_LUNA]);

  for (const message of ["429 TPM limit exceeded", "OpenAI-compatible async completion qa timed out after 90000ms", "gateway refused report generation", "401 authentication failed"]) {
    const calls: unknown[] = [];
    await assert.rejects(withClassicDiagnosticFallback(MINIMAX_M3, async model => {
      calls.push(model);
      throw new Error(message);
    }), { message });
    assert.deepEqual(calls, [MINIMAX_M3]);
  }
});
