"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { PaymentConfigResponse } from "@levelup/contracts";
import { api } from "@/lib/api";
import { useUiLocale } from "@/lib/locale";
import { ArrowRight, Package } from "lucide-react";

export function StarterBundleOffer({ href = "/flow/start" }: { href?: string }) {
  const en = useUiLocale() === "en";
  const [bundle, setBundle] = useState<PaymentConfigResponse["starterBundle"]>();
  useEffect(() => { let live = true; api.getPaymentConfig().then(value => { if (live) setBundle(value.starterBundle); }).catch(() => {}); return () => { live = false; }; }, []);
  if (!bundle?.enabled) return null;
  return <section className="starter-bundle-offer" data-testid="bundle-offer">
    <div className="starter-bundle-heading"><Package size={22} /><h2>{en ? bundle.nameEn : bundle.nameRu}</h2></div>
    <strong className="cyan">{bundle.eurLabel} / {bundle.rubLabel}</strong>
    <p>{en ? `Full report + ${bundle.navigatorMonths} months of Navigator + ${bundle.repeatDiagnostics} repeat full diagnostics during access.` : `Полный отчёт + Навигатор на ${bundle.navigatorMonths} мес. + повторные полные диагностики в период доступа: ${bundle.repeatDiagnostics}.`}</p>
    <p className="muted">{en ? "One-time BetaTransfer payment, no automatic renewal. Available methods and the final local-currency quote depend on your country and provider limits." : "Разовая оплата через BetaTransfer, без автопродления. Способы оплаты и итоговая сумма в местной валюте зависят от страны и лимитов провайдера."}</p>
    <Link className="button" href={href}>{en ? "Choose the bundle" : "Выбрать пакет"}<ArrowRight size={18} /></Link>
  </section>;
}
