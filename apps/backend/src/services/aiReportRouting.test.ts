import assert from "node:assert/strict";
import test from "node:test";
import {
  asyncCompletionRetryDelay,
  isAsyncCompletionPollingTimeoutError,
  isRetryableAsyncCompletionError,
  isTerminalAsyncProviderError,
  normalizeCompatibleChatMessages,
  stableRequestFingerprint,
  shouldFallbackToSyncCompletionAfterAsyncError
} from "./aiReportRouting.js";

test("API Gate TPM and RPM retries wait for the next window, not a few seconds", () => {
  assert.equal(asyncCompletionRetryDelay("429: TPM limit exceeded", 5000, 120_500), 60_500);
  assert.equal(asyncCompletionRetryDelay("429: RPM limit exceeded", 5000, 179_500), 5000);
  assert.equal(asyncCompletionRetryDelay("429: RPD limit exceeded", 5000, 120_500), 5000);
  assert.equal(asyncCompletionRetryDelay("504 Gateway Time-out", 5000, 120_500), 5000);
});

test("async completion 504 is retryable but does not fall back to sync report generation", () => {
  const message = "OpenAI-compatible async completion failed with 504: 504 Gateway Time-out";

  assert.equal(isRetryableAsyncCompletionError(message), true);
  assert.equal(shouldFallbackToSyncCompletionAfterAsyncError(message), false);
});

test("bare async 429 is retried in the queue, not sent to synchronous generation", () => {
  const message = "OpenAI-compatible async completion failed with 429:";
  assert.equal(isRetryableAsyncCompletionError(message), true);
  assert.equal(shouldFallbackToSyncCompletionAfterAsyncError(message), false);
});

test("unsupported async endpoint can fall back to sync report generation", () => {
  const message = "OpenAI-compatible async completion failed with 404: /chat/completions/async not found";

  assert.equal(isRetryableAsyncCompletionError(message), true);
  assert.equal(shouldFallbackToSyncCompletionAfterAsyncError(message), true);
});

test("async polling timeout is not retried as a new long-running job", () => {
  const message = "OpenAI-compatible async completion job-1 attempt 1 timed out after 600000ms";

  assert.equal(isRetryableAsyncCompletionError(message), true);
  assert.equal(isAsyncCompletionPollingTimeoutError(message), true);
  assert.equal(shouldFallbackToSyncCompletionAfterAsyncError(message), false);
});

test("compatible chat message normalization adds missing text part type", () => {
  const messages = normalizeCompatibleChatMessages([
    {
      role: "user",
      content: [
        { text: "Опиши картинку" },
        { type: "image_url", image_url: { url: "https://example.com/a.jpg" } }
      ]
    }
  ]);

  assert.deepEqual(messages[0]?.content, [
    { text: "Опиши картинку", type: "text" },
    { type: "image_url", image_url: { url: "https://example.com/a.jpg" } }
  ]);
});

test("provider unavailable can fall back to sync report generation", () => {
  const message = "OpenAI-compatible async completion job-1 attempt 1 failed: {\"code\":\"provider_unavailable\",\"message\":\"Provider request failed\"}";

  assert.equal(isRetryableAsyncCompletionError(message), true);
  assert.equal(isTerminalAsyncProviderError(message), true);
  assert.equal(shouldFallbackToSyncCompletionAfterAsyncError(message), true);
});

test("async idempotency fingerprint changes only when the request body changes", () => {
  const request = { model: "gpt-4o-mini", messages: [{ role: "user", content: "report" }] };

  assert.equal(stableRequestFingerprint(request), stableRequestFingerprint({ ...request }));
  assert.notEqual(
    stableRequestFingerprint(request),
    stableRequestFingerprint({ ...request, messages: [{ role: "user", content: "updated report" }] })
  );
});
