ALTER TABLE "TelegramAccount" ADD COLUMN "coachingEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "TelegramLinkToken" ADD COLUMN "coachProfileId" TEXT, ADD COLUMN "locale" TEXT;
ALTER TABLE "TelegramLinkToken" ADD CONSTRAINT "TelegramLinkToken_coachProfileId_fkey" FOREIGN KEY ("coachProfileId") REFERENCES "CoachProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "TelegramLinkToken_coachProfileId_expiresAt_idx" ON "TelegramLinkToken"("coachProfileId", "expiresAt");

CREATE TABLE "CoachTelegramAccount" (
  "coachProfileId" TEXT NOT NULL,
  "telegramUserId" TEXT NOT NULL,
  "chatId" TEXT NOT NULL,
  "username" TEXT,
  "locale" TEXT NOT NULL DEFAULT 'ru',
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CoachTelegramAccount_pkey" PRIMARY KEY ("coachProfileId"),
  CONSTRAINT "CoachTelegramAccount_coachProfileId_fkey" FOREIGN KEY ("coachProfileId") REFERENCES "CoachProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CoachTelegramAccount_telegramUserId_key" ON "CoachTelegramAccount"("telegramUserId");

-- Existing inbox events must not be sent retrospectively. Future reminders have not happened yet.
ALTER TABLE "CoachNotification" ADD COLUMN "telegramNextAttemptAt" TIMESTAMP(3),
  ADD COLUMN "telegramAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "telegramSentAt" TIMESTAMP(3);
ALTER TABLE "CoachNotification" ALTER COLUMN "telegramNextAttemptAt" SET DEFAULT CURRENT_TIMESTAMP;
UPDATE "CoachNotification" SET "telegramNextAttemptAt" = "availableAt"
WHERE "kind" = 'DEADLINE_REMINDER' AND "availableAt" > timezone('UTC', now());
CREATE INDEX "CoachNotification_telegramNextAttemptAt_availableAt_idx" ON "CoachNotification"("telegramNextAttemptAt", "availableAt");
