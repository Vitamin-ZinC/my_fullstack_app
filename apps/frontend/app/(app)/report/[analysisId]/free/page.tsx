"use client";
import { useUiLocale } from "@/lib/locale";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { isCareerRoadmapVersion, type FreeReportResponse, type PaymentConfigResponse } from "@levelup/contracts";
import { IkigaiPremiumMap } from "@/components/IkigaiPremiumMap";
import { almaJobBenefits } from "@/components/AlmaJobReport";
import { api, restoreSessionFromUrl } from "@/lib/api";
import { bundleBenefits, bundleOfferQuery } from "@/lib/bundleOffer";
import { freeReportOffers } from "@/lib/messages";
import { useSiteText } from "@/lib/useSiteText";
import { Check } from "lucide-react";

export default function FreeReportPage() {
  const locale = useUiLocale();
  const text = useSiteText().report.free;
  const offers = freeReportOffers[locale];
  const { analysisId } = useParams<{ analysisId: string }>();
  const [result, setResult] = useState<FreeReportResponse | null>(null);
  const report = result?.reportFree;
  const benefits = isCareerRoadmapVersion(result?.reportFormatVersion) ? almaJobBenefits(locale) : text.premiumBenefits;
  const [error, setError] = useState("");
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfigResponse | null>(null);
  const bundle = paymentConfig?.starterBundle?.enabled ? paymentConfig.starterBundle : null;
  const payHref = `/pay/${analysisId}`;

  useEffect(() => {
    restoreSessionFromUrl();
    setResult(null);
    setError("");
    let active = true;
    api.getFreeReport(analysisId)
      .then((result) => { if (active) setResult(result); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : text.loadError); });
    return () => { active = false; };
  }, [analysisId, text.loadError]);

  useEffect(() => {
    let active = true;
    api.getPaymentConfig().then(config => { if (active) setPaymentConfig(config); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  return (
    <article className="stack free-report-layout" data-testid="free-report-page">
      <div className="free-report-intro">
        <div className="eyebrow">{text.eyebrow}</div>
        <h1 className="ub">{report ? text.title : text.loading}</h1>
        <p className="muted">{report ? text.subtitle : text.pending}</p>
      </div>
      {error && <div className="card" style={{ borderColor: "var(--danger)" }}>{error}</div>}
      {report && <div className="free-report-content">
        <div className="card cyan-border free-status-card">
          <div className="ub">{text.statusTitle}</div>
          <p>{text.statusIntro}</p>
          <h2 className="ub cyan">{report.profession}</h2>
          <p>{report.summary}</p>
          {report.key_insight && (
            <div className="free-key-insight">
              <div className="ub cyan">{text.insightTitle}</div>
              <p>{report.key_insight}</p>
            </div>
          )}
        </div>
        <section className="free-report-offers" aria-labelledby="free-offer-title" data-testid="free-report-offers">
          <h2 id="free-offer-title">{offers.title}</h2>
          <p className="muted">{offers.intro}</p>
          <div className="free-report-options">
            <div className="free-report-option">
              <h3>{offers.reportOnly}</h3>
              <Link className="button" data-testid="open-pro-report-link" href={payHref}>
                {offers.chooseReport}{paymentConfig?.priceLabel ? ` · ${paymentConfig.priceLabel}` : ""}
              </Link>
            </div>
            {bundle && (
              <div className="free-report-option" data-testid="bundle-offer">
                <h3>{locale === "en" ? bundle.nameEn : bundle.nameRu}</h3>
                <p>{bundleBenefits(bundle.navigatorMonths, bundle.repeatDiagnostics, locale === "en").join(" · ")}</p>
                <Link className="button" href={payHref + bundleOfferQuery}>{offers.chooseBundle} · {bundle.eurLabel}</Link>
              </div>
            )}
          </div>
          <p className="muted">{offers.paymentNote}</p>
          <h3>{offers.details}</h3>
          <ul className="premium-benefits" data-testid="premium-benefits">{benefits.map((item, index) => <li key={index}><Check size={18} aria-hidden="true" /><span>{item}</span></li>)}</ul>
        </section>
        <div className="free-report-map-card" data-testid="free-report-map">
          <h2>{text.intersectionsTitle}</h2>
          <IkigaiPremiumMap freeMode showPanel={false} />
          <p className="muted">{text.mapMeaning}</p>
        </div>
      </div>}
    </article>
  );
}
