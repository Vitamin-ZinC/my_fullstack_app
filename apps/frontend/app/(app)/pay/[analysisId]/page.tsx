"use client";
import { uiText, useUiLocale } from "@/lib/locale";


import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { CreditCard, Lock, Percent, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { api, restoreSessionFromUrl } from "@/lib/api";
import { useSiteText } from "@/lib/useSiteText";
import { bundleBenefits, bundleOfferQuery } from "@/lib/bundleOffer";
import { isCareerRoadmapVersion, type PaymentConfigResponse, type StarterBundleAccess } from "@levelup/contracts";
import { almaJobBenefits } from "@/components/AlmaJobReport";

export default function PayPage() {
  const locale = useUiLocale();
  const en = locale === "en";
  const siteText = useSiteText();
  const text = siteText.report.payment;
  const { analysisId } = useParams<{ analysisId: string }>();
  const bundleSelected = useSearchParams().get("offer") === "bundle";
  const [promoCode, setPromoCode] = useState("");
  const [message, setMessage] = useState("");
  const [priceFailed, setPriceFailed] = useState(false);
  const [priceAttempt, setPriceAttempt] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [config, setConfig] = useState<PaymentConfigResponse | null>(null);
  const [bundleAccess, setBundleAccess] = useState<StarterBundleAccess | null>(null);
  const [currency, setCurrency] = useState<"eur" | "rub">("eur");
  const [pendingOrder, setPendingOrder] = useState<Awaited<ReturnType<typeof api.getPaymentOrder>>["order"]>(null);
  const [roadmapReport, setRoadmapReport] = useState(false);
  const bundle = config?.starterBundle;
  const priceLabel = config?.priceLabel;
  const payPath = `/pay/${analysisId}`;

  useEffect(() => {
    restoreSessionFromUrl();
    setMounted(true);
    let cancelled = false;
    setPriceFailed(false);
    api.getPaymentConfig()
      .then((config) => {
        if (!cancelled) setConfig(config);
      })
      .catch(() => {
        if (!cancelled) { setConfig(null); setPriceFailed(true); }
      });
    api.getBundleAccess().then(value => { if (!cancelled) setBundleAccess(value); }).catch(() => {});
    api.getPaymentOrder(analysisId).then(value => { if (!cancelled) setPendingOrder(value.order); }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [priceAttempt, analysisId]);

  useEffect(() => {
    let active = true;
    setRoadmapReport(false);
    api.getStatus(analysisId).then(status => {
      if (active) setRoadmapReport(isCareerRoadmapVersion(status.reportFormatVersion));
    }).catch(() => undefined);
    return () => { active = false; };
  }, [analysisId]);

  async function createCheckout(product: "REPORT" | "STARTER" = "REPORT", checkoutCurrency: "eur" | "rub" = currency) {
    setBusy(true);
    setMessage("");
    const normalizedPromoCode = promoCode.trim();
    try {
      const session = await api.createCheckoutSession(analysisId, product === "REPORT" && !pendingOrder ? normalizedPromoCode : undefined, product, product === "STARTER" ? checkoutCurrency : undefined);
      if (session.amount === 0) setMessage(text.openedByPromo);
      window.location.assign(session.url);
    } catch (reason) {
      if (product === "STARTER") {
        setMessage(en ? "Could not open payment. Please try again." : "Не удалось открыть оплату. Попробуйте ещё раз.");
      } else setMessage(reason instanceof Error ? reason.message : text.startFailed);
      api.getPaymentOrder(analysisId).then(value => setPendingOrder(value.order)).catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  async function claimIncludedReport() {
    setBusy(true); setMessage("");
    try { window.location.assign((await api.claimBundleReport(analysisId)).url); }
    catch { setMessage(en ? "The included diagnostic is unavailable or a payment is already pending." : "Повторная диагностика недоступна или уже есть незавершённая оплата."); }
    finally { setBusy(false); }
  }

  return (
    <div className="flow-inner" data-testid="payment-page">
      <div className="ub very-muted analysis-kicker">{text.eyebrow}</div>
      <h1 className="ub flow-title">{pendingOrder
        ? (en ? "Continue payment" : "Продолжить оплату")
        : bundleSelected ? (bundle ? en ? bundle.nameEn : bundle.nameRu : en ? "ORKEN bundle" : "Пакет ORKEN") : text.title}</h1>

      {!pendingOrder && !config && <div className="payment-price-card card" role="status">
        {priceFailed ? text.priceUnavailable : text.priceLoading}
        {priceFailed && <button type="button" className="button secondary" onClick={() => setPriceAttempt(value => value + 1)}><RefreshCw size={16} />{text.retryPrice}</button>}
      </div>}

      {!pendingOrder && !bundleSelected && config && <>
      <div className="payment-price-card card cyan-border">
        <div className="ub cyan">{priceLabel}</div>
        <p className="muted">{en ? "One full report. For cards issued outside Russia and Belarus." : "Один полный отчёт. Для карт, выпущенных за пределами России и Беларуси."}</p>
      </div>
      <div className="card">
        <div className="ub muted instruction-title">{text.compareTitle}</div>
        <div className="compare-table">
          <div className="compare-row">
            <div className="compare-col">
              <h3>Free</h3>
              {text.compareFree.map((item) => <div key={item}>{item}</div>)}
            </div>
            <div className="compare-col premium">
              <h3 className="cyan">Premium</h3>
              {(roadmapReport ? almaJobBenefits(locale) : siteText.report.free.premiumBenefits).map((item) => <div key={item}>{item}</div>)}
            </div>
          </div>
        </div>
      </div>

      <div className="card promo-code-card">
        <div className="ub muted instruction-title">{text.promoTitle}</div>
        <label className="promo-code-field">
          <Percent size={18} />
          <input
            className="input"
            data-testid="promo-code-input"
            value={promoCode}
            onChange={(event) => setPromoCode(event.target.value.toUpperCase())}
            placeholder={text.promoPlaceholder}
            disabled={!mounted || busy || Boolean(pendingOrder)}
            autoComplete="off"
          />
        </label>
        <p className="muted">{en ? "A code that covers the full price unlocks the report without payment." : "Если промокод покрывает всю стоимость, отчёт откроется без оплаты."}</p>
      </div>

      </>}
      {!pendingOrder && !bundleSelected &&
      <button className="button" data-testid="checkout-button" onClick={() => createCheckout()} disabled={!mounted || busy || !priceLabel}>
        <CreditCard size={18} /> {busy ? text.busy : `${en ? "Open full report" : "Открыть полный отчёт"} · ${priceLabel ?? ""}`}
      </button>}
      {pendingOrder && <section className="card stack cyan-border" data-testid="resume-payment">
        <p>{pendingOrder.bundleName ?? (en ? "Full report" : "Полный отчёт")} · {pendingOrder.priceLabel}</p>
        {pendingOrder.productCode === "STARTER" && <ul className="bundle-benefits">{bundleBenefits(pendingOrder.navigatorMonths, pendingOrder.repeatDiagnostics, en).map(item => <li key={item}>{item}</li>)}</ul>}
        <button className="button" disabled={busy} onClick={() => createCheckout(pendingOrder.productCode === "STARTER" ? "STARTER" : "REPORT", pendingOrder.currency === "rub" ? "rub" : "eur")}>{en ? "Resume existing checkout" : "Вернуться к созданной оплате"}</button>
      </section>}
      {!pendingOrder && Boolean(bundleAccess?.remainingDiagnostics) && <section className="card stack cyan-border" data-testid="included-diagnostic">
        <h2>{en ? "Included repeat diagnostic" : "Повторная диагностика из пакета"}</h2>
        <p>{en ? "Available" : "Доступно"}: {bundleAccess?.remainingDiagnostics}</p>
        <button className="button" disabled={busy} onClick={claimIncludedReport}>{en ? "Use included diagnostic" : "Использовать диагностику из пакета"}</button>
      </section>}
      {!pendingOrder && bundleSelected && bundle?.enabled && <section className="card stack cyan-border" data-testid="starter-bundle">
        <h2 className="cyan">{bundle.eurLabel}</h2>
        <ul className="bundle-benefits">{bundleBenefits(bundle.navigatorMonths, bundle.repeatDiagnostics, en).map(item => <li key={item}>{item}</li>)}</ul>
        <p className="muted">{en ? "One-time payment. No automatic renewal." : "Разовая оплата. Без автопродления."}</p>
        {bundleAccess?.authenticated && <fieldset className="bundle-card-choice" disabled={busy}>
          <legend>{en ? "Where was your card issued?" : "Где выпущена ваша карта?"}</legend>
          <label><input type="radio" name="card-region" value="eur" checked={currency === "eur"} onChange={() => setCurrency("eur")} />{en ? "Outside Russia and Belarus" : "За пределами России и Беларуси"}</label>
          <label><input type="radio" name="card-region" value="rub" checked={currency === "rub"} onChange={() => setCurrency("rub")} />{en ? "Russia or Belarus" : "Россия или Беларусь"}</label>
        </fieldset>}
        {bundleAccess?.authenticated && currency === "rub" && <p className="muted">{en ? "Available banks and the final amount are shown before you pay. Belarusian cards are not yet confirmed." : "Доступные банки и итоговая сумма будут показаны до оплаты. Приём карт Беларуси пока не подтверждён."}</p>}
        {bundleAccess?.authenticated
          ? <button className="button" disabled={busy || !bundle.checkoutAvailable} onClick={() => createCheckout("STARTER")}><CreditCard size={18} />{busy ? text.busy : (en ? "Continue to payment" : "Перейти к оплате")}</button>
          : <Link className="button" href={`/login?next=${encodeURIComponent(payPath + bundleOfferQuery)}`}>{en ? "Sign in to buy the bundle" : "Войти для покупки пакета"}</Link>}
        {!bundle.checkoutAvailable && <p role="status">{en ? "Bundle payments are temporarily unavailable." : "Оплата пакета временно недоступна."}</p>}
      </section>}
      {!pendingOrder && bundleSelected && config && !bundle?.enabled && <p role="status">{en ? "The bundle is currently unavailable." : "Пакет сейчас недоступен."}</p>}
      <div className="secure-copy muted"><Lock size={15} /><span>{en ? "ORKEN does not store your card details." : "ORKEN не хранит данные вашей карты."}</span></div>
      <p className="legal-inline-links">
        {uiText(" Нажимая кнопку оплаты, вы принимаете ")}<Link href="/offer" target="_blank">{uiText("публичную оферту")}</Link> {uiText(" и соглашаетесь с ")}<Link href="/privacy" target="_blank">{uiText("политикой конфиденциальности")}</Link>.
      </p>
      {message && <div className="card" role="alert">{message}</div>}
      {!pendingOrder && (bundleSelected
        ? <Link className="button secondary" href={payPath}>{en ? "Buy the report only" : "Купить только отчёт"}</Link>
        : bundle?.enabled && <Link className="button secondary" href={payPath + bundleOfferQuery}>{en ? "Choose the bundle" : "Выбрать пакет"} · {bundle.eurLabel}</Link>)}
      <Link className="button secondary" href={`/report/${analysisId}/free`}>{text.backToFree}</Link>
    </div>
  );
}
