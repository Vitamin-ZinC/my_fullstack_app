"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Bell, CheckCheck, X } from "lucide-react";
import type { CoachNotificationInbox, CoachNotificationKind } from "@levelup/contracts";
import { api, ApiRequestError, coachApi } from "@/lib/api";
import { getFormatLocale, uiText, useUiLocale } from "@/lib/locale";
import AssignmentDeadline from "./AssignmentDeadline";
import styles from "./CoachingNotifications.module.css";

const labels: Record<CoachNotificationKind, string> = {
  ASSIGNMENT_CREATED: "Новое задание",
  COACH_FEEDBACK: "Новая обратная связь",
  DEADLINE_REMINDER: "Скоро срок выполнения",
  CLIENT_REPLY: "Клиент ответил",
  ASSIGNMENT_COMPLETED: "Задание выполнено",
};

export type CoachingNotificationTarget = { relationshipId: string; section: "feedback" | "assignments" };

export default function CoachingNotifications({ role, onOpen }: {
  role: "expert" | "client";
  onOpen: (target: CoachingNotificationTarget) => void | Promise<void>;
}) {
  useUiLocale();
  const [inbox, setInbox] = useState<CoachNotificationInbox | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const sequence = useRef(0);
  const panelId = useId();

  const refresh = useCallback(async () => {
    const requestId = ++sequence.current;
    try {
      const result = await (role === "expert" ? coachApi.notifications() : api.coachingNotifications());
      if (requestId === sequence.current) {
        setInbox(result);
        setError(false);
      }
    } catch (reason) {
      if (requestId !== sequence.current) return;
      if (reason instanceof ApiRequestError && reason.status === 401) {
        setInbox(null);
        setOpen(false);
      } else {
        setError(true);
      }
    }
  }, [role]);

  useEffect(() => {
    const refreshVisible = () => { if (!document.hidden) void refresh(); };
    void refresh();
    const timer = window.setInterval(refreshVisible, 20_000);
    window.addEventListener("focus", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      sequence.current++;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpen(false); button.current?.focus(); }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  async function mark(input: { id: string } | { all: true }) {
    const markRead = role === "expert" ? coachApi.readNotifications : api.readCoachingNotifications;
    await markRead(input);
    await refresh();
  }

  async function markAll() {
    setBusy(true);
    try { await mark({ all: true }); }
    catch { setError(true); }
    finally { setBusy(false); }
  }

  if (!inbox) return null;
  const count = inbox.unreadCount;
  const title = uiText("Уведомления");
  return <div className={styles.root} ref={root}>
    <button ref={button} className={styles.icon} type="button" aria-label={count ? uiText("Уведомления: {v0} непрочитанных", { v0: count }) : title} title={title} aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => { setOpen(!open); if (!open) void refresh(); }}>
      <Bell size={19} aria-hidden="true" />
      {count > 0 && <span className={styles.count} aria-hidden="true">{count > 99 ? "99+" : count}</span>}
    </button>
    {open && <section id={panelId} className={styles.panel} aria-label={title}>
      <div className={styles.header}>
        <strong>{title}</strong>
        <button type="button" className={styles.icon} aria-label={uiText("Закрыть уведомления")} onClick={() => { setOpen(false); button.current?.focus(); }}><X size={16} aria-hidden="true" /></button>
      </div>
      {count > 0 && <button className={styles.mark} type="button" onClick={() => void markAll()} disabled={busy}><CheckCheck size={16} aria-hidden="true" /> {uiText("Отметить все прочитанными")}</button>}
      {error && <p className={styles.empty} role="status">{uiText("Не удалось обновить уведомления")}</p>}
      {!inbox.items.length && !error && <p className={styles.empty}>{uiText("Уведомлений пока нет")}</p>}
      <ul className={styles.list}>{inbox.items.map(item => <li key={item.id}>
        <button type="button" className={styles.item} data-unread={!item.readAt} onClick={async () => {
          setOpen(false);
          button.current?.focus();
          try {
            await onOpen({
              relationshipId: item.relationshipId,
              section: item.kind === "COACH_FEEDBACK" || item.kind === "CLIENT_REPLY" ? "feedback" : "assignments",
            });
            if (!item.readAt) await mark({ id: item.id });
          } catch { setError(true); }
        }}>
          <strong>{uiText(labels[item.kind])}</strong>
          {(item.personName || item.assignmentTitle) && <span>{[item.personName, item.assignmentTitle].filter(Boolean).join(" / ")}</span>}
          <AssignmentDeadline dueAt={item.dueAt} />
          <time dateTime={item.availableAt}>{new Intl.DateTimeFormat(getFormatLocale(), { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.availableAt))}</time>
        </button>
      </li>)}</ul>
    </section>}
  </div>;
}
