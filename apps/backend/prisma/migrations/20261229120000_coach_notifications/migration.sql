CREATE TYPE "CoachNotificationKind" AS ENUM ('ASSIGNMENT_CREATED', 'COACH_FEEDBACK', 'DEADLINE_REMINDER', 'CLIENT_REPLY', 'ASSIGNMENT_COMPLETED');

CREATE TABLE "CoachNotification" (
    "id" TEXT NOT NULL,
    "relationshipId" TEXT NOT NULL,
    "kind" "CoachNotificationKind" NOT NULL,
    "assignmentId" TEXT,
    "messageId" TEXT,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),
    CONSTRAINT "CoachNotification_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CoachNotification_relationshipId_fkey" FOREIGN KEY ("relationshipId") REFERENCES "CoachClientRelationship"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CoachNotification_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "CoachAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CoachNotification_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "CoachMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "CoachNotification_kind_assignmentId_key" ON "CoachNotification"("kind", "assignmentId");
CREATE UNIQUE INDEX "CoachNotification_kind_messageId_key" ON "CoachNotification"("kind", "messageId");
CREATE INDEX "CoachNotification_relationshipId_availableAt_readAt_idx" ON "CoachNotification"("relationshipId", "availableAt", "readAt");

-- Schedule only future deadlines; never replay historical messages or completions.
INSERT INTO "CoachNotification" ("id", "relationshipId", "kind", "assignmentId", "availableAt")
SELECT 'deadline-' || a."id", a."relationshipId", 'DEADLINE_REMINDER', a."id", GREATEST(a."dueAt" - INTERVAL '24 hours', CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
FROM "CoachAssignment" a
JOIN "CoachClientRelationship" r ON r."id" = a."relationshipId"
WHERE a."status" = 'OPEN' AND a."dueAt" > CURRENT_TIMESTAMP AT TIME ZONE 'UTC' AND r."status" = 'ACTIVE';
