"use client";

import Link from "next/link";
import { AudioLines, ScanFace, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { api, getAnalysisDraft } from "@/lib/api";
import { useSiteText } from "@/lib/useSiteText";
import { bundleBenefits, withSelectedBundle } from "@/lib/bundleOffer";
import { useUiLocale } from "@/lib/locale";
import type { PaymentConfigResponse } from "@levelup/contracts";

export default function DiagnosticStartPage() {
  const text = useSiteText();
  const copy = text.flow.start;
  const en = useUiLocale() === "en";
  const [config, setConfig] = useState<PaymentConfigResponse | null>(null);
  const [bundleSelected, setBundleSelected] = useState(false);
  const [resume, setResume] = useState("");
  useEffect(() => {
    let active = true;
    setBundleSelected(withSelectedBundle("/flow/voice") !== "/flow/voice");
    api.getPaymentConfig().then(value => { if (active) setConfig(value); }).catch(() => undefined);
    try {
      const draft = getAnalysisDraft();
      if (draft) {
        setResume(window.sessionStorage.getItem("levelup_voice_ready") === "1" ? "/flow/face" : "/flow/voice");
        api.getStatus(draft.analysisId).then(result => {
          if (active && ["QUEUED", "TRANSCRIBING", "ANALYZING", "PROCESSING", "DONE"].includes(result.status)) setResume("/flow/analysis");
        }).catch(() => { if (active) setResume(""); });
      }
    } catch { /* Starting a new diagnostic does not require browser storage. */ }
    return () => { active = false; };
  }, []);
  const icons = [AudioLines, ScanFace, Sparkles];
  const consentParts = copy.consent.split(/(Оферт[а-яё]*|Политик[а-яё]*\s+конфиденциальности|\bTerms(?:\s+of\s+Service)?\b|\bPrivacy\s+Policy\b)/giu);
  return <article className="diagnostic-start stack" data-testid="diagnostic-start-page">
    <header className="diagnostic-start-header">
      <div><div className="eyebrow">{copy.eyebrow}</div><h1 className="ub">{copy.title}</h1><p className="muted">{copy.copy}</p></div>
      <img src="/assets/orken-penguin-transparent.png" alt="" width={160} height={180} />
    </header>
    <section aria-labelledby="diagnostic-steps-title">
      <h2 id="diagnostic-steps-title">{copy.stepsTitle}</h2>
      <ol className="diagnostic-start-steps">{copy.steps.map(([title, description], index) => {
        const Icon = icons[index] || Sparkles;
        return <li key={title}><Icon aria-hidden="true" size={28} /><h3>{index + 1}. {title}</h3><p>{description}</p></li>;
      })}</ol>
    </section>
    <section className="diagnostic-start-results" aria-labelledby="diagnostic-result-title">
      <h2 id="diagnostic-result-title">{copy.resultTitle}</h2>
      <p>{copy.free}</p>
      {bundleSelected ? (config?.starterBundle?.enabled && <>
        <h3>{en ? config.starterBundle.nameEn : config.starterBundle.nameRu} · {config.starterBundle.eurLabel}</h3>
        <ul className="bundle-benefits">{bundleBenefits(config.starterBundle.navigatorMonths, config.starterBundle.repeatDiagnostics, en).map(item => <li key={item}>{item}</li>)}</ul>
      </>) : <>
        <h3>{config ? copy.premium.replace("{price}", config.priceLabel) : text.report.payment.title}</h3>
        <p>{copy.premiumCopy}</p>
      </>}
    </section>
    <p className="muted" data-testid="diagnostic-consent-note">{consentParts.map((part, index) => index % 2
      ? <Link key={index} href={/^(Оферт|Terms)/iu.test(part) ? "/offer" : "/privacy"}>{part}</Link>
      : part)}</p>
    <Link className="button" data-testid="diagnostic-begin" href={bundleSelected ? withSelectedBundle("/flow/voice") : "/flow/voice"}>{copy.begin}</Link>
    {resume && <Link className="button secondary" href={bundleSelected ? withSelectedBundle(resume) : resume}>{copy.resume}</Link>}
  </article>;
}
