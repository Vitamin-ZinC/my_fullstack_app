import { prisma } from "../lib/prisma.js";

export function isPersonalTelegramDestination(chatId: string, telegramUserId: string) {
  return chatId === telegramUserId && /^[1-9]\d{0,19}$/.test(chatId);
}

export function clientCoachingTelegramAccount(userId: string) {
  return prisma.telegramAccount.findFirst({
    where: { userId },
    orderBy: [{ linkedAt: "desc" }, { id: "desc" }],
    select: { id: true, username: true, status: true, coachingEnabled: true, linkedAt: true, chatId: true, telegramUserId: true },
  });
}
