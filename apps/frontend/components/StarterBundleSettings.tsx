"use client";

import { useEffect, useState } from "react";
import type { AppSetting, StarterBundleConfig } from "@levelup/contracts";
import { adminApi } from "@/lib/api";
import { useUiLocale } from "@/lib/locale";
import { Save } from "lucide-react";

export function StarterBundleSettings({ settings, onSaved }: { settings: AppSetting[]; onSaved: () => Promise<void> }) {
  const en = useUiLocale() === "en";
  const initial = settings.find(item => item.key === "starter_bundle")?.value as StarterBundleConfig | undefined;
  const [form, setForm] = useState(initial ?? { enabled: true, nameRu: "Пакет ORKEN", nameEn: "ORKEN bundle", amountEur: 1200, amountRub: 100000, navigatorMonths: 3, repeatDiagnostics: 1 });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => { if (initial) setForm(initial); }, [initial]);
  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      await adminApi.upsertSetting("starter_bundle", form);
      await onSaved(); setMessage(en ? "Saved. Existing purchases are unchanged." : "Сохранено. Уже оплаченные пакеты не изменились.");
    } catch { setMessage(en ? "Could not save. Check the fields and retry." : "Не удалось сохранить. Проверьте поля и повторите."); }
    finally { setBusy(false); }
  }
  return <section className="card stack admin-section-card" data-testid="admin-starter-bundle">
    <h2>{en ? "One-time ORKEN bundle" : "Разовый пакет ORKEN"}</h2>
    <form onSubmit={save} className="stack">
      <label><input type="checkbox" checked={form.enabled} onChange={event => setForm({ ...form, enabled: event.target.checked })} /> {en ? "Available for new purchases" : "Доступен для новых покупок"}</label>
      <div className="grid grid-3">
        <label className="stack">{en ? "Russian name" : "Название на русском"}<input className="input" required maxLength={100} value={form.nameRu} onChange={event => setForm({ ...form, nameRu: event.target.value })} /></label>
        <label className="stack">{en ? "English name" : "Название на английском"}<input className="input" required maxLength={100} value={form.nameEn} onChange={event => setForm({ ...form, nameEn: event.target.value })} /></label>
        <label className="stack">{en ? "EUR price, cents" : "Цена EUR, в центах"}<input className="input" type="number" min={100} max={1000000} step={1} required value={form.amountEur} onChange={event => setForm({ ...form, amountEur: Number(event.target.value) })} /></label>
        <label className="stack">{en ? "RUB price, kopecks" : "Цена RUB, в копейках"}<input className="input" type="number" min={100} max={100000000} step={1} required value={form.amountRub} onChange={event => setForm({ ...form, amountRub: Number(event.target.value) })} /></label>
        <label className="stack">{en ? "Navigator, calendar months" : "Навигатор, календарных месяцев"}<input className="input" type="number" min={1} max={24} step={1} required value={form.navigatorMonths} onChange={event => setForm({ ...form, navigatorMonths: Number(event.target.value) })} /></label>
        <label className="stack">{en ? "Repeat full diagnostics" : "Повторных полных диагностик"}<input className="input" type="number" min={0} max={20} step={1} required value={form.repeatDiagnostics} onChange={event => setForm({ ...form, repeatDiagnostics: Number(event.target.value) })} /></label>
      </div>
      <p className="muted">{en ? "Includes the initial full report. Repeat diagnostics must be used during Navigator access. BetaTransfer is one-time only; available payment methods depend on country, merchant limits and the final quote. Changes apply to new orders only." : "Включает первый полный отчёт. Повторные диагностики доступны в период доступа к Навигатору. BetaTransfer: только разовая оплата; способы зависят от страны, лимитов мерчанта и итоговой суммы. Изменения применяются только к новым заказам."}</p>
      <button className="button" disabled={busy} type="submit"><Save size={18} />{en ? "Save bundle" : "Сохранить пакет"}</button>
      <p className="muted">{en ? "For RUB bundle purchases, referral commission uses the EUR catalog price saved in the order, not a live exchange rate." : "Для рублёвого пакета база реферальной комиссии: EUR-цена, сохранённая в заказе. Это не пересчёт по валютному курсу."}</p>
      {message && <p role="status">{message}</p>}
    </form>
  </section>;
}
