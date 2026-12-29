import assert from "node:assert/strict";
import test from "node:test";
import { assignmentNotifications, messageNotification, readCoachNotificationsSchema, visibleCoachNotifications } from "./coachNotifications.js";

const now = new Date("2027-01-13T00:00:00.000Z");
const assignment = { id: "task-1", relationshipId: "relationship-1", createdAt: now };

test("assignment creates one notification immediately and one exactly a day before its deadline", () => {
  const events = assignmentNotifications({ ...assignment, dueAt: new Date("2027-01-15T00:00:00.000Z") });
  assert.deepEqual(events, [
    { kind: "ASSIGNMENT_CREATED", assignmentId: "task-1", relationshipId: "relationship-1", availableAt: now },
    { kind: "DEADLINE_REMINDER", assignmentId: "task-1", relationshipId: "relationship-1", availableAt: new Date("2027-01-14T00:00:00.000Z") },
  ]);
});

test("assignments due in a day or less do not ping immediately twice", () => {
  for (const dueAt of [null, new Date("2027-01-12"), new Date("2027-01-13"), new Date("2027-01-14")]) {
    assert.deepEqual(assignmentNotifications({ ...assignment, dueAt }).map(event => event.kind), ["ASSIGNMENT_CREATED"]);
  }
});

test("feedback and reply use reciprocal recipients and only reference the source message", () => {
  const message = { id: "message-1", relationshipId: "relationship-1", createdAt: now, text: "private" };
  assert.deepEqual(messageNotification({ ...message, authorRole: "COACH" }), {
    kind: "COACH_FEEDBACK", messageId: "message-1", relationshipId: "relationship-1", availableAt: now,
  });
  assert.equal(messageNotification({ ...message, authorRole: "CLIENT" }).kind, "CLIENT_REPLY");
});

test("read and list scopes isolate roles and owners; reminders require a future deadline and open task", () => {
  assert.deepEqual(visibleCoachNotifications({ coachProfileId: "expert-1" }, now), {
    relationship: { coachProfileId: "expert-1", status: "ACTIVE" },
    availableAt: { lte: now },
    kind: { in: ["CLIENT_REPLY", "ASSIGNMENT_COMPLETED"] },
  });
  assert.deepEqual(visibleCoachNotifications({ userId: "client-1" }, now), {
    relationship: { userId: "client-1", status: "ACTIVE" },
    availableAt: { lte: now },
    OR: [
      { kind: { in: ["ASSIGNMENT_CREATED", "COACH_FEEDBACK"] } },
      { kind: "DEADLINE_REMINDER", assignment: { status: "OPEN", dueAt: { gt: now } } },
    ],
  });
  for (const input of [{}, { all: false }, { id: "n1", all: true }, { all: true, userId: "another" }]) {
    assert.equal(readCoachNotificationsSchema.safeParse(input).success, false);
  }
  assert.equal(readCoachNotificationsSchema.safeParse({ id: "n1" }).success, true);
  assert.equal(readCoachNotificationsSchema.safeParse({ all: true }).success, true);
});
