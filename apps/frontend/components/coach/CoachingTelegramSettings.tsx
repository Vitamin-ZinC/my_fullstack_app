"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Bell, ExternalLink, Unlink } from "lucide-react";
import type { CoachingTelegramStatus } from "@levelup/contracts";
import { api, coachApi } from "@/lib/api";
import { uiText, useUiLocale } from "@/lib/locale";
import { openTelegramConnectUrl } from "@/lib/telegram";
import styles from "./CoachingTelegramSettings.module.css";

export default function CoachingTelegramSettings({ role }: { role: "expert" | "client" }) {
  useUiLocale();
  const expert = role === "expert";
  const headingId = useId();
  const [status, setStatus] = useState<CoachingTelegramStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const sequence = useRef(0);

  const refresh = useCallback(async () => {
    const requestId = ++sequence.current;
    try {
      const value = await (expert ? coachApi.telegram() : api.coachingTelegram());
      if (requestId !== sequence.current) return;
      setStatus(value);
      setError(false);
      if (value.linked) setPending(false);
    } catch {
      if (requestId === sequence.current) setError(true);
    }
  }, [expert]);

  useEffect(() => {
    void refresh();
    const check = () => { if (!document.hidden) void refresh(); };
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      sequence.current++;
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [refresh]);

  async function save(action: () => Promise<unknown>) {
    setBusy(true);
    setError(false);
    try { await action(); await refresh(); }
    catch { setError(true); }
    finally { setBusy(false); }
  }

  async function connect() {
    setBusy(true);
    setError(false);
    try {
      const result = await (expert ? coachApi.telegramLink() : api.coachingTelegramLink());
      openTelegramConnectUrl(result.connectUrl);
      setPending(true);
    } catch { setError(true); }
    finally { setBusy(false); }
  }

  return <section className={styles.settings} aria-labelledby={headingId}>
    <div className={styles.label}><Bell size={17} aria-hidden="true" /><h2 id={headingId}>{uiText("Уведомления в Telegram")}</h2></div>
    {!status && !error && <span role="status">{uiText("Проверяем подключение Telegram...")}</span>}
    {status?.configured === false && <span>{uiText("Telegram-бот временно недоступен")}</span>}
    {status?.configured && (status.linked
      ? <div className={styles.actions}>
          <label><input type="checkbox" checked={status.enabled} disabled={busy} onChange={(event) => {
            const enabled = event.currentTarget.checked;
            void save(() => expert ? coachApi.setTelegram(enabled) : api.setCoachingTelegram(enabled));
          }} /> {uiText("Получать уведомления в Telegram")}</label>
          {status.username && <span className={styles.username}>@{status.username}</span>}
          {expert && <button className={styles.button} type="button" disabled={busy} onClick={() => void save(coachApi.disconnectTelegram)}>
            <Unlink size={15} aria-hidden="true" /> {uiText("Отвязать Telegram")}
          </button>}
        </div>
      : <div className={styles.actions}>
          <button className={styles.button} type="button" disabled={busy} onClick={() => void connect()}><ExternalLink size={15} aria-hidden="true" /> {uiText("Подключить Telegram")}</button>
          {pending && <button className={styles.button} type="button" onClick={() => void refresh()}>{uiText("Проверить подключение Telegram")}</button>}
        </div>)}
    {error && <div className={styles.actions}>
      <span role="status">{uiText("Не удалось обновить настройки Telegram")}</span>
      {!status && <button className={styles.button} type="button" onClick={() => void refresh()}>{uiText("Проверить подключение Telegram")}</button>}
    </div>}
  </section>;
}
