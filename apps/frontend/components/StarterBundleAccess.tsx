"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { StarterBundleAccess as BundleAccess } from "@levelup/contracts";
import { api } from "@/lib/api";
import { useUiLocale } from "@/lib/locale";

export function StarterBundleAccess() {
  const en = useUiLocale() === "en";
  const [access, setAccess] = useState<BundleAccess | null>(null);
  useEffect(() => { let live = true; api.getBundleAccess().then(value => { if (live) setAccess(value); }).catch(() => {}); return () => { live = false; }; }, []);
  if (!access?.accessEndsAt) return null;
  return <section className="card stack" data-testid="bundle-access">
    <h2>{en ? "Your ORKEN bundle" : "Ваш пакет ORKEN"}</h2>
    <p>{en ? "Navigator access until" : "Навигатор доступен до"} {new Date(access.accessEndsAt).toLocaleDateString(en ? "en-GB" : "ru-RU")}</p>
    <p>{en ? "Included repeat diagnostics remaining" : "Осталось повторных диагностик"}: {access.remainingDiagnostics}</p>
    <p className="muted">{en ? "One-time payment, no automatic renewal. Use included diagnostics before access expires. Existing Stripe subscriptions are not cancelled by this purchase." : "Разовая оплата, без автопродления. Используйте диагностики до завершения доступа. Покупка пакета не отменяет ранее оформленную подписку Stripe."}</p>
    {access.remainingDiagnostics > 0 && <Link className="button secondary" href="/flow/start">{en ? "Start included diagnostic" : "Пройти повторную диагностику"}</Link>}
  </section>;
}
