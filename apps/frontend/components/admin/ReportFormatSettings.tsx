"use client";

import Link from "next/link";
import { useState } from "react";
import { ALMA_JOB_PILOT_SETTING, CAREER_PREVIEW_KEY, normalizePilotReferralCode, REPORT_FORMAT_MODES, REPORT_FORMAT_SETTING, type AppSetting, type ReportFormatMode } from "@levelup/contracts";
import { adminApi } from "@/lib/api";
import { useUiLocale } from "@/lib/locale";

export function ReportFormatSettings({ settings, onSaved }: { settings: AppSetting[]; onSaved: () => Promise<void> }) {
  const en = useUiLocale() === "en";
  const active = REPORT_FORMAT_MODES.find(mode => settings.some(setting => setting.key === REPORT_FORMAT_SETTING && setting.value === mode)) ?? "classic";
  const [selected, setSelected] = useState<ReportFormatMode | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const activePilotCode = normalizePilotReferralCode(settings.find(setting => setting.key === ALMA_JOB_PILOT_SETTING)?.value) ?? "";
  const [pilotDraft, setPilotDraft] = useState<string | null>(null);
  const [pilotBusy, setPilotBusy] = useState(false);
  const [pilotMessage, setPilotMessage] = useState("");
  const pilotCode = (pilotDraft ?? activePilotCode).trim();
  const mode = selected ?? active;
  const labels = en
    ? { classic: "V1: Classic", preview: "V2: Admin preview", career: "V2: All new diagnostics", premium: "V4: ORKEN Premium" }
    : { classic: "V1: Классический", preview: "V2: Тест для администратора", career: "V2: Для всех новых диагностик", premium: "V4: Премиум ORKEN" };

  return <section className="card stack admin-section-card">
    <h2>{en ? "Report format" : "Формат отчёта"}</h2>
    <form className="stack" onSubmit={async event => {
      event.preventDefault();
      setBusy(true);
      setMessage("");
      try {
        await adminApi.upsertSetting(REPORT_FORMAT_SETTING, mode);
        await onSaved();
        setSelected(null);
        setMessage(en ? "Saved" : "Сохранено");
      } catch {
        setMessage(en ? "Could not save report format" : "Не удалось сохранить формат отчёта");
      } finally { setBusy(false); }
    }}>
      <label className="stack">
        {en ? "For new diagnostics" : "Для новых диагностик"}
        <select className="input" value={mode} onChange={event => setSelected(REPORT_FORMAT_MODES.find(value => value === event.target.value) ?? "classic")}>
          {REPORT_FORMAT_MODES.map(value => <option key={value} value={value}>{labels[value]}</option>)}
        </select>
      </label>
      <button className="button" type="submit" disabled={busy || mode === active}>{en ? "Save format" : "Сохранить формат"}</button>
      {message && <p role="status">{message}</p>}
    </form>
    {active === "preview" && <Link className="button" href="/flow/start" onClick={event => {
      try { sessionStorage.setItem(CAREER_PREVIEW_KEY, "1"); }
      catch {
        event.preventDefault();
        setMessage(en ? "Browser storage is required for preview" : "Для теста нужно разрешить хранилище браузера");
      }
    }}>
      {en ? "Try V2 diagnostic" : "Пройти тестовую диагностику V2"}
    </Link>}
    <hr />
    <h3>{en ? "V3: Alma Job pilot" : "V3: Пилот Алма Джоб"}</h3>
    <form className="stack" onSubmit={async event => {
      event.preventDefault();
      const code = normalizePilotReferralCode(pilotCode);
      if (!code && pilotCode) {
        setPilotMessage(en ? "Enter the referral code, not the full URL." : "Укажите реферальный код, а не ссылку целиком.");
        return;
      }
      setPilotBusy(true);
      setPilotMessage("");
      try {
        await adminApi.upsertSetting(ALMA_JOB_PILOT_SETTING, code ?? "");
        await onSaved();
        setPilotDraft(null);
        setPilotMessage(code ? (en ? "Referral code saved" : "Реферальный код сохранён") : (en ? "Referral code removed" : "Реферальный код удалён"));
      } catch {
        setPilotMessage(en ? "Could not save the pilot code" : "Не удалось сохранить код пилота");
      } finally { setPilotBusy(false); }
    }}>
      <label className="stack">
        {en ? "Alma Job referral code" : "Реферальный код Алма Джоб"}
        <input className="input" value={pilotDraft ?? activePilotCode} onChange={event => setPilotDraft(event.target.value)} maxLength={120} />
      </label>
      <p className="muted">{en ? "The referral code only takes effect when the public pilot is enabled on the server. An empty code disables access by link." : "Код начнёт действовать только после включения публичного пилота на сервере. Пустой код отключает доступ по ссылке."}</p>
      <button className="button" type="submit" disabled={pilotBusy || pilotCode === activePilotCode}>{en ? "Save pilot code" : "Сохранить код пилота"}</button>
      {pilotMessage && <p role="status">{pilotMessage}</p>}
    </form>
    <Link className="button secondary" href="/flow/start" onClick={event => {
      try { sessionStorage.setItem(CAREER_PREVIEW_KEY, "alma-job"); }
      catch {
        event.preventDefault();
        setPilotMessage(en ? "Browser storage is required for preview" : "Для теста нужно разрешить хранилище браузера");
      }
    }}>
      {en ? "Try V3 diagnostic" : "Пройти тестовую диагностику V3"}
    </Link>
  </section>;
}
