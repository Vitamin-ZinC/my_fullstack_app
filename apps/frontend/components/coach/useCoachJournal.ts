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
    let allowed: Snapshot["allowed"];
    let watchdog: ReturnType<typeof setTimeout>;
    const update = (next: Snapshot["allowed"]) => {
      if (allowed === next) return;
      allowed = next;
      setLoaded(null);
      setSnapshot({ relationshipId, allowed });
    };
    update(null);
    const source = coachApi.journalStream(relationshipId);
    source.onmessage = ({ data }) => {
      try {
        const event = JSON.parse(data);
        update(typeof event?.allowed === "boolean" ? event.allowed : null);
      } catch { update(null); }
      clearTimeout(watchdog);
      watchdog = setTimeout(() => update(null), 12_000);
    };
    source.onerror = () => update(null);
    return () => {
      clearTimeout(watchdog);
      source.close();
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
