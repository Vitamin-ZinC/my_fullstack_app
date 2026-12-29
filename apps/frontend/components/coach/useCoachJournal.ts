import { useEffect, useState } from "react";
import type { CoachClientDetail } from "@levelup/contracts";
import { coachApi } from "@/lib/api";

type Snapshot = { relationshipId: string; allowed: boolean | null };
type Loaded = { access: Snapshot; insights: CoachClientDetail["insights"] | null };

export function useCoachJournal(relationshipId: string | undefined, showInsights: boolean) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!relationshipId) return;
    let active = true;
    let allowed: Snapshot["allowed"] = null;
    let request: AbortController | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const update = (next: Snapshot["allowed"]) => {
      if (allowed === next) return;
      allowed = next;
      setLoaded(null);
      setSnapshot({ relationshipId, allowed });
    };
    setSnapshot(null);
    setLoaded(null);
    const watch = async () => {
      if (!active) return;
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), 12_000);
      const previous = allowed;
      try {
        const response = await coachApi.journalAccess(relationshipId, previous, controller.signal);
        if (!active) return;
        if (controller.signal.aborted || typeof response?.allowed !== "boolean") throw new Error("Missing journal access state");
        update(response.allowed);
        retryTimer = setTimeout(() => void watch(), response.allowed === previous ? 250 : 0);
      } catch {
        if (!active) return;
        update(null);
        retryTimer = setTimeout(() => void watch(), 1500);
      } finally { clearTimeout(timeout); }
    };
    const offline = () => {
      update(null);
      request?.abort();
    };
    window.addEventListener("offline", offline);
    void watch();
    return () => {
      active = false;
      window.removeEventListener("offline", offline);
      clearTimeout(retryTimer);
      request?.abort();
    };
  }, [relationshipId]);

  const access = relationshipId && snapshot?.relationshipId === relationshipId ? snapshot : null;
  const approved = access?.allowed === true ? access : null;
  useEffect(() => {
    if (!approved || !showInsights) return;
    const abort = new AbortController();
    setLoaded(null);
    coachApi.client(approved.relationshipId, { journal: true, signal: abort.signal }).then(detail => {
      if (!abort.signal.aborted) {
        setLoaded({ access: approved, insights: detail.client.status === "ACTIVE" && detail.client.journalConsent ? detail.insights : null });
      }
    }).catch(() => {
      if (!abort.signal.aborted) setLoaded({ access: approved, insights: null });
    });
    return () => { abort.abort(); setLoaded(null); };
  }, [approved, showInsights, retry]);

  // A response started before the last revocation can never populate a new grant.
  const result = showInsights && approved && loaded?.access === approved ? loaded : null;
  return {
    allowed: access?.allowed ?? null,
    insights: result?.insights,
    failed: result?.insights === null,
    reload: () => setRetry(value => value + 1)
  };
}
