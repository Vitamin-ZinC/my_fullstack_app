import assert from "node:assert/strict";
import test from "node:test";

process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/orken_test";
process.env.TELEGRAM_BOT_TOKEN ??= "test-token";
process.env.TELEGRAM_BOT_USERNAME = "@myorken_bot";

const { buildTelegramConnectUrl, hashTelegramToken, isPrivateTelegramChat, processTelegramUpdate } = await import("./telegramBot.js");
const { prisma } = await import("../lib/prisma.js");

test("Telegram connect URL uses the current bot username without a leading at-sign", () => {
  assert.equal(
    buildTelegramConnectUrl("token with spaces"),
    "https://t.me/myorken_bot?start=token%20with%20spaces"
  );
});

test("personal Telegram bot rejects group and supergroup contexts", () => {
  assert.equal(isPrivateTelegramChat("private"), true);
  assert.equal(isPrivateTelegramChat(undefined), true);
  assert.equal(isPrivateTelegramChat("group"), false);
  assert.equal(isPrivateTelegramChat("supergroup"), false);
});

test("an expert's one-time link only binds the private chat to their expert profile", async t => {
  const token = "expert-test-token";
  let used = false;
  const links: any[] = [];
  function stub(model: any, name: string, value: (...args: any[]) => unknown) {
    const original = model[name];
    model[name] = t.mock.fn(value);
    t.after(() => { model[name] = original; });
  }
  t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true }));
  stub(prisma.telegramLinkToken, "findFirst", async ({ where }) => {
    assert.equal(where.tokenHash, hashTelegramToken(token));
    return { id: "token-id", coachProfileId: "coach-id", locale: "en" };
  });
  stub(prisma, "$transaction", async action => action({
    $queryRaw: async () => [],
    telegramLinkToken: { updateMany: async () => {
      if (used) return { count: 0 };
      used = true;
      return { count: 1 };
    } },
    coachProfile: { findFirst: async () => ({ id: "coach-id" }) },
    coachTelegramAccount: { upsert: async (args: unknown) => links.push(args) },
  }));
  const update = (id: number, type: string) => ({
    update_id: 1, message: { message_id: 1, chat: { id, type }, from: { id: 100 }, text: "/start " + token },
  });
  assert.equal((await processTelegramUpdate(update(-100, "group")) as { ignored?: boolean }).ignored, true);
  assert.equal((await processTelegramUpdate(update(101, "private")) as { ignored?: boolean }).ignored, true);
  assert.equal((await processTelegramUpdate(update(100, "private")) as { linked?: boolean }).linked, true);
  assert.equal((await processTelegramUpdate(update(100, "private")) as { linked?: boolean }).linked, false);
  assert.equal(links.length, 1);
  assert.deepEqual(links[0].where, { coachProfileId: "coach-id" });
  assert.equal(links[0].create.chatId, "100");
  assert.equal(links[0].create.locale, "en");
});
