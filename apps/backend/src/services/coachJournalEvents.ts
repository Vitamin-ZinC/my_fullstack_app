import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";

type Listener = (revoked: boolean) => void;
const topic = "coach-journal-access";
const instance = randomUUID();
const listeners = new Map<string, Set<Listener>>();
let relay: Redis | undefined;

function dispatch(relationshipId: string, revoked: boolean) {
  for (const listener of listeners.get(relationshipId) ?? []) listener(revoked);
}

export function connectCoachJournalRelay(redis: Redis) {
  relay = redis;
  const subscriber = redis.duplicate();
  // Open streams also check Postgres periodically if the relay is unavailable.
  subscriber.on("error", () => {});
  subscriber.on("message", (channel, payload) => {
    if (channel !== topic) return;
    try {
      const event = JSON.parse(payload);
      if (event.instance !== instance && typeof event.relationshipId === "string" && typeof event.revoked === "boolean") {
        dispatch(event.relationshipId, event.revoked);
      }
    } catch { /* ignore malformed invalidations */ }
  });
  void subscriber.subscribe(topic).catch(() => undefined);
  return () => { relay = undefined; subscriber.disconnect(); };
}

export function subscribeCoachJournal(relationshipId: string, listener: Listener) {
  const bucket = listeners.get(relationshipId) ?? new Set<Listener>();
  bucket.add(listener);
  listeners.set(relationshipId, bucket);
  return () => {
    bucket.delete(listener);
    if (!bucket.size) listeners.delete(relationshipId);
  };
}

export function notifyCoachJournal(relationshipId: string, revoked: boolean) {
  dispatch(relationshipId, revoked);
  if (relay?.status === "ready") {
    void relay.publish(topic, JSON.stringify({ instance, relationshipId, revoked })).catch(() => undefined);
  }
}
