import { localizeStaticText, normalizeUiLocale } from "@levelup/contracts";
import type { CoachNotificationKind } from "@prisma/client";
import { env } from "../env.js";
import { prisma } from "../lib/prisma.js";
import { clientCoachingTelegramAccount, isPersonalTelegramDestination } from "./coachingTelegramAccounts.js";
import { isTelegramConfigured, sendTelegramMessage, TelegramSendError } from "./telegramBot.js";

const events: Record<CoachNotificationKind, { expert: boolean; label: string }> = {
  ASSIGNMENT_CREATED: { expert: false, label: "Новое задание" },
  COACH_FEEDBACK: { expert: false, label: "Новая обратная связь" },
  DEADLINE_REMINDER: { expert: false, label: "Скоро срок выполнения" },
  CLIENT_REPLY: { expert: true, label: "Клиент ответил" },
  ASSIGNMENT_COMPLETED: { expert: true, label: "Задание выполнено" },
};

const maxAttempts = 4;
const maxAge = 24 * 60 * 60 * 1000;

export function coachingTelegramPayload(kind: CoachNotificationKind, locale: string, origin: string) {
  const { expert, label } = events[kind];
  const uiLocale = normalizeUiLocale(locale);
  const url = new URL(expert ? "/coach" : "/habits/coaching", origin);
  if (uiLocale === "en") url.searchParams.set("lang", "en");
  return {
    text: localizeStaticText(label, uiLocale),
    keyboard: { inline_keyboard: [[{ text: localizeStaticText("Открыть кабинет", uiLocale), url: url.toString() }]] },
  };
}

export function shouldSendCoachingTelegram(event: {
  kind: CoachNotificationKind;
  relationshipStatus: string;
  userStatus: string;
  expertStatus: string;
  assignment: { status: string; dueAt: Date | null } | null;
}, now: Date) {
  return event.relationshipStatus === "ACTIVE" && event.userStatus === "ACTIVE" && event.expertStatus !== "SUSPENDED"
    && (event.kind !== "DEADLINE_REMINDER" || (event.assignment?.status === "OPEN" && Boolean(event.assignment.dueAt && event.assignment.dueAt > now)));
}

export function coachingTelegramRetryAt(attempt: number, error: unknown, now: Date) {
  if (attempt >= maxAttempts) return null;
  if (error instanceof TelegramSendError && error.status !== 429 && error.status < 500) return null;
  const retryMs = error instanceof TelegramSendError && Number.isFinite(error.retryAfterSeconds)
    ? Math.max(30_000, (error.retryAfterSeconds ?? 0) * 1000)
    : 30_000 * 2 ** (attempt - 1);
  return new Date(now.getTime() + Math.min(retryMs, maxAge));
}

async function deliver(id: string) {
  const now = new Date();
  const pending = await prisma.coachNotification.findUnique({
    where: { id },
    select: { telegramNextAttemptAt: true, telegramAttempts: true, availableAt: true },
  });
  if (!pending?.telegramNextAttemptAt || pending.telegramNextAttemptAt > now || pending.availableAt > now) return;
  const attempt = pending.telegramAttempts + 1;
  const claimed = await prisma.coachNotification.updateMany({
    where: { id, telegramNextAttemptAt: pending.telegramNextAttemptAt, telegramAttempts: pending.telegramAttempts },
    data: { telegramAttempts: attempt, telegramNextAttemptAt: new Date(now.getTime() + 2 * 60_000) },
  });
  if (!claimed.count) return;

  let nextAttempt: Date | null = null;
  let sentAt: Date | undefined;
  try {
    if (attempt > maxAttempts || pending.availableAt.getTime() <= now.getTime() - maxAge) return;
    const row = await prisma.coachNotification.findUnique({
      where: { id },
      select: {
        kind: true, availableAt: true,
        relationship: { select: {
          status: true, userId: true, user: { select: { locale: true, status: true } },
          coachProfile: { select: { status: true, telegramAccount: { select: { enabled: true, locale: true, linkedAt: true, chatId: true, telegramUserId: true } } } },
        } },
        assignment: { select: { status: true, dueAt: true } },
      },
    });
    if (!row) return;
    const { relationship: rel } = row;
    if (!shouldSendCoachingTelegram({
      kind: row.kind, assignment: row.assignment, relationshipStatus: rel.status, userStatus: rel.user.status, expertStatus: rel.coachProfile.status
    }, now)) return;
    const expert = events[row.kind].expert;
    const coachAccount = expert ? rel.coachProfile.telegramAccount : null;
    const clientAccount = expert ? null : await clientCoachingTelegramAccount(rel.userId);
    const destination = coachAccount?.enabled ? coachAccount : clientAccount?.status === "ACTIVE" && clientAccount.coachingEnabled ? clientAccount : null;
    if (!destination || destination.linkedAt > row.availableAt || !isPersonalTelegramDestination(destination.chatId, destination.telegramUserId)) return;
    const msg = coachingTelegramPayload(row.kind, coachAccount?.locale ?? rel.user.locale, env.APP_ORIGIN);
    const result = await sendTelegramMessage(destination.chatId, msg.text, msg.keyboard);
    if (result?.ok === true) sentAt = new Date();
  } catch (error) {
    nextAttempt = coachingTelegramRetryAt(attempt, error, new Date());
    console.warn("Coaching Telegram delivery failed", { attempt, status: error instanceof TelegramSendError ? error.status : "unavailable", willRetry: Boolean(nextAttempt) });
  } finally {
    await prisma.coachNotification.updateMany({
      where: { id, telegramAttempts: attempt },
      data: { telegramNextAttemptAt: nextAttempt, ...(sentAt ? { telegramSentAt: sentAt } : {}) },
    });
  }
}

let sweeping = false;
export async function sendDueCoachingTelegramNotifications() {
  if (!isTelegramConfigured() || sweeping) return;
  sweeping = true;
  try {
    const now = new Date();
    const rows = await prisma.coachNotification.findMany({
      where: { telegramNextAttemptAt: { lte: now }, availableAt: { lte: now } },
      orderBy: [{ telegramNextAttemptAt: "asc" }, { id: "asc" }],
      select: { id: true }, take: 40,
    });
    for (let i = 0; i < rows.length; i += 4) {
      const outcomes = await Promise.allSettled(rows.slice(i, i + 4).map(row => deliver(row.id)));
      if (outcomes.some(item => item.status === "rejected")) console.warn("Coaching Telegram notification could not be processed");
    }
  } finally {
    sweeping = false;
  }
}
