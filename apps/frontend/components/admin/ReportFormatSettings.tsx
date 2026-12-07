"use client";

import Link from "next/link";
import { useState } from "react";
import { CAREER_PREVIEW_KEY, REPORT_FORMAT_MODES, REPORT_FORMAT_SETTING, type AppSetting, type ReportFormatMode } from "@levelup/contracts";
import { adminApi } from "@/lib/api";
import { useUiLocale } from "@/lib/locale";

export function ReportFormatSettings({ settings, onSaved }: { settings: AppSetting[]; onSaved: () => Promise<void> }) {
  const en = useUiLocale() === "en";
  const active = REPORT_FORMAT_MODES.find(mode => settings.some(setting => setting.key === REPORT_FORMAT_SETTING && setting.value === mode)) ?? "classic";
  const [selected, setSelected] = useState<ReportFormatMode | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const mode = selected ?? active;
  const labels = en
    ? { classic: "V1: Classic", preview: "V2: Admin preview", career: "V2: All new diagnostics" }
    : { classic: "V1: Классический", preview: "V2: Тест для администратора", career: "V2: Для всех новых диагностик" };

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
  </section>;
}
