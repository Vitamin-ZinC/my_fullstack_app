import assert from "node:assert/strict";
import test from "node:test";

process.env.DATABASE_URL ??= "postgresql://test:test@127.0.0.1:1/orken_test";
process.env.TELEGRAM_BOT_TOKEN = "test-token";
process.env.TELEGRAM_BOT_USERNAME = "test_bot";
process.env.TELEGRAM_WEBHOOK_SECRET = "test-webhook";
process.env.APP_ORIGIN = "https://orken.test";

const { prisma } = await import("../lib/prisma.js");
const { coachingTelegramPayload, coachingTelegramRetryAt, shouldSendCoachingTelegram, sendDueCoachingTelegramNotifications } = await import("./coachingTelegramDelivery.js");
const { TelegramSendError } = await import("./telegramBot.js");
const { isPersonalTelegramDestination } = await import("./coachingTelegramAccounts.js");

test("Telegram messages contain only the event and role link, localized without credentials", () => {
  for (const kind of ["ASSIGNMENT_CREATED", "COACH_FEEDBACK", "DEADLINE_REMINDER"] as const) {
    const payload = coachingTelegramPayload(kind, "ru", "https://orken.test");
    assert.equal(payload.keyboard.inline_keyboard[0][0].url, "https://orken.test/habits/coaching");
    assert.doesNotMatch(payload.text, /\n|https?:|@/);
  }
  assert.deepEqual(coachingTelegramPayload("CLIENT_REPLY", "en", "https://orken.test"), {
    text: "Client replied",
    keyboard: { inline_keyboard: [[{ text: "Open workspace", url: "https://orken.test/coach?lang=en" }]] },
  });
  assert.equal(coachingTelegramPayload("ASSIGNMENT_COMPLETED", "ru", "https://orken.test").keyboard.inline_keyboard[0][0].url, "https://orken.test/coach");
  assert.equal(isPersonalTelegramDestination("-123", "-123"), false);
  assert.equal(isPersonalTelegramDestination("123", "456"), false);
  assert.equal(isPersonalTelegramDestination("123", "123"), true);
});

test("completed or expired deadlines and inactive relationships do not send; retries respect Telegram errors", () => {
  const now = new Date();
  const event = {
    kind: "DEADLINE_REMINDER" as const, relationshipStatus: "ACTIVE", userStatus: "ACTIVE", expertStatus: "APPROVED",
    assignment: { status: "OPEN", dueAt: new Date(now.getTime() + 60_000) },
  };
  assert.equal(shouldSendCoachingTelegram(event, now), true);
  assert.equal(shouldSendCoachingTelegram({ ...event, relationshipStatus: "ENDED" }, now), false);
  assert.equal(shouldSendCoachingTelegram({ ...event, assignment: { ...event.assignment, status: "COMPLETED" } }, now), false);
  assert.equal(shouldSendCoachingTelegram({ ...event, assignment: { ...event.assignment, dueAt: now } }, now), false);
  assert.equal(shouldSendCoachingTelegram({ ...event, expertStatus: "SUSPENDED" }, now), false);
  assert.equal(coachingTelegramRetryAt(1, new TelegramSendError(403), now), null);
  assert.equal(coachingTelegramRetryAt(4, new TelegramSendError(500), now), null);
  assert.equal(coachingTelegramRetryAt(1, new TelegramSendError(429, 120), now)?.getTime(), now.getTime() + 120_000);
});

test("the worker delivers both roles once and does not send to unlinked or disabled recipients", async t => {
  const now = new Date();
  const linkedAt = new Date(now.getTime() - 10_000);
  const expert = { enabled: true, locale: "en", linkedAt, chatId: "100", telegramUserId: "100" };
  const user = { status: "ACTIVE", locale: "ru" };
  const relationship = (userId: string) => ({ status: "ACTIVE", userId, user, coachProfile: { status: "APPROVED", telegramAccount: expert } });
  const queue = [
    { id: "1", kind: "COACH_FEEDBACK", relationship: relationship("linked") },
    { id: "2", kind: "CLIENT_REPLY", relationship: relationship("linked") },
    { id: "3", kind: "ASSIGNMENT_CREATED", relationship: relationship("unlinked") },
    { id: "4", kind: "ASSIGNMENT_CREATED", relationship: relationship("opted-out") },
  ].map(row => ({ ...row, assignment: null, telegramAttempts: 0, availableAt: now, telegramNextAttemptAt: now as Date | null, telegramSentAt: null as Date | null }));
  const deliveries: Array<{ chat_id: string; text: string }> = [];
  function stub(model: any, name: string, value: (...args: any[]) => unknown) {
    const original = model[name];
    model[name] = t.mock.fn(value);
    t.after(() => { model[name] = original; });
  }
  t.mock.method(globalThis, "fetch", async (_input: Parameters<typeof fetch>[0], options?: Parameters<typeof fetch>[1]) => {
    deliveries.push(JSON.parse(options?.body as string));
    return Response.json({ ok: true });
  });
  stub(prisma.coachNotification, "findMany", async () => queue.filter(row => row.telegramNextAttemptAt));
  stub(prisma.coachNotification, "findUnique", async ({ where }) => queue.find(row => row.id === where.id));
  stub(prisma.coachNotification, "updateMany", async ({ where, data }) => {
    const row = queue.find(candidate => candidate.id === where.id && candidate.telegramAttempts === where.telegramAttempts);
    if (!row) return { count: 0 };
    Object.assign(row, data);
    return { count: 1 };
  });
  stub(prisma.telegramAccount, "findFirst", async ({ where }) => where.userId === "unlinked" ? null : ({
    status: "ACTIVE", coachingEnabled: where.userId !== "opted-out", chatId: "200", telegramUserId: "200", linkedAt,
  }));
  await Promise.all([sendDueCoachingTelegramNotifications(), sendDueCoachingTelegramNotifications()]);
  await sendDueCoachingTelegramNotifications();
  assert.deepEqual(deliveries.map(({ chat_id, text }) => [chat_id, text]).sort(), [
    ["100", "Client replied"], ["200", "Новая обратная связь"],
  ]);
  assert.ok(queue.every(row => row.telegramAttempts === 1 && row.telegramNextAttemptAt === null));
  assert.deepEqual(queue.filter(row => row.telegramSentAt instanceof Date).map(row => row.id), ["1", "2"]);
});
