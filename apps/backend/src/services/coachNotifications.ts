import type { CoachNotificationInbox } from "@levelup/contracts";
import type { CoachAssignment, CoachMessage, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";

type Recipient = { coachProfileId: string } | { userId: string };
const dayMs = 24 * 60 * 60 * 1000;

export const readCoachNotificationsSchema = z.union([
  z.object({ id: z.string().min(1).max(128) }).strict(),
  z.object({ all: z.literal(true) }).strict(),
]);

export function assignmentNotifications(assignment: Pick<CoachAssignment, "id" | "relationshipId" | "createdAt" | "dueAt">): Prisma.CoachNotificationCreateManyInput[] {
  const { id: assignmentId, relationshipId, createdAt, dueAt } = assignment;
  const events: Prisma.CoachNotificationCreateManyInput[] = [
    { kind: "ASSIGNMENT_CREATED", assignmentId, relationshipId, availableAt: createdAt },
  ];
  const reminderAt = dueAt && new Date(dueAt.getTime() - dayMs);
  if (reminderAt && reminderAt > createdAt) {
    events.push({ kind: "DEADLINE_REMINDER", assignmentId, relationshipId, availableAt: reminderAt });
  }
  return events;
}

export function messageNotification(message: Pick<CoachMessage, "id" | "relationshipId" | "authorRole" | "createdAt">): Prisma.CoachNotificationCreateManyInput {
  return {
    kind: message.authorRole === "COACH" ? "COACH_FEEDBACK" : "CLIENT_REPLY",
    relationshipId: message.relationshipId,
    messageId: message.id,
    availableAt: message.createdAt,
  };
}

export function visibleCoachNotifications(recipient: Recipient, now: Date): Prisma.CoachNotificationWhereInput {
  const expert = "coachProfileId" in recipient;
  return {
    relationship: { ...recipient, status: "ACTIVE" },
    availableAt: { lte: now },
    ...(expert
      ? { kind: { in: ["CLIENT_REPLY", "ASSIGNMENT_COMPLETED"] } }
      : { OR: [
          { kind: { in: ["ASSIGNMENT_CREATED", "COACH_FEEDBACK"] } },
          { kind: "DEADLINE_REMINDER", assignment: { status: "OPEN", dueAt: { gt: now } } },
        ] }),
  };
}

export async function listCoachNotifications(recipient: Recipient): Promise<CoachNotificationInbox> {
  const where = visibleCoachNotifications(recipient, new Date());
  const [rows, unreadCount] = await prisma.$transaction([
    prisma.coachNotification.findMany({
      where, take: 30, orderBy: [{ availableAt: "desc" }, { id: "desc" }],
      select: {
        id: true, relationshipId: true, kind: true, availableAt: true, readAt: true,
        assignment: { select: { title: true, dueAt: true } },
        relationship: { select: { user: { select: { name: true } }, coachProfile: { select: { displayName: true } } } },
      },
    }),
    prisma.coachNotification.count({ where: { ...where, readAt: null } }),
  ], { isolationLevel: "RepeatableRead" });
  return {
    unreadCount,
    items: rows.map(({ assignment, relationship, availableAt, readAt, ...row }) => ({
      ...row,
      personName: "coachProfileId" in recipient ? relationship.user.name : relationship.coachProfile.displayName,
      assignmentTitle: assignment?.title ?? null,
      dueAt: assignment?.dueAt?.toISOString() ?? null,
      availableAt: availableAt.toISOString(),
      readAt: readAt?.toISOString() ?? null,
    })),
  };
}

export async function markCoachNotificationsRead(recipient: Recipient, input: z.infer<typeof readCoachNotificationsSchema>) {
  const now = new Date();
  await prisma.coachNotification.updateMany({
    where: { ...visibleCoachNotifications(recipient, now), readAt: null, ...("id" in input ? { id: input.id } : {}) },
    data: { readAt: now },
  });
  return { ok: true };
}
