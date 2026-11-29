"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { PaymentConfigResponse } from "@levelup/contracts";
import { api } from "@/lib/api";
import { useUiLocale } from "@/lib/locale";
import { ArrowRight, Package } from "lucide-react";
import { bundleBenefits, bundleOfferQuery } from "@/lib/bundleOffer";

export function StarterBundleOffer({ href = "/flow/start" }: { href?: string }) {
  const en = useUiLocale() === "en";
  const [bundle, setBundle] = useState<PaymentConfigResponse["starterBundle"]>();
  useEffect(() => { let live = true; api.getPaymentConfig().then(value => { if (live) setBundle(value.starterBundle); }).catch(() => {}); return () => { live = false; }; }, []);
  if (!bundle?.enabled) return null;
  return <section className="starter-bundle-offer" data-testid="bundle-offer">
    <div className="starter-bundle-heading"><Package size={22} /><h2>{en ? bundle.nameEn : bundle.nameRu}</h2></div>
    <strong className="cyan">{bundle.eurLabel}</strong>
    <ul className="bundle-benefits">{bundleBenefits(bundle.navigatorMonths, bundle.repeatDiagnostics, en).map(item => <li key={item}>{item}</li>)}</ul>
    <p className="muted">{en ? "Pay once by card. No automatic renewal." : "Разовая оплата картой. Без автопродления."}</p>
    <Link className="button" href={href + bundleOfferQuery}>{en ? "Choose the bundle" : "Выбрать пакет"}<ArrowRight size={18} /></Link>
  </section>;
}
