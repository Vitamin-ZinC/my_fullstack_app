"use client";
import { uiText, getFormatLocale, useUiLocale } from "@/lib/locale";


import Link from "next/link";
import { useParams } from "next/navigation";
import { CreditCard, Lock, Percent, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { api, restoreSessionFromUrl } from "@/lib/api";
import { useSiteText } from "@/lib/useSiteText";
import type { PaymentConfigResponse, StarterBundleAccess } from "@levelup/contracts";

export default function PayPage() {
  const locale = useUiLocale();
  const en = locale === "en";
  const siteText = useSiteText();
  const text = siteText.report.payment;
  const { analysisId } = useParams<{ analysisId: string }>();
  const [promoCode, setPromoCode] = useState("");
  const [message, setMessage] = useState("");
  const [priceLabel, setPriceLabel] = useState<string | null>(null);
  const [priceFailed, setPriceFailed] = useState(false);
  const [priceAttempt, setPriceAttempt] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [config, setConfig] = useState<PaymentConfigResponse | null>(null);
  const [bundleAccess, setBundleAccess] = useState<StarterBundleAccess | null>(null);
  const [currency, setCurrency] = useState<"eur" | "rub">("eur");
  const [pendingOrder, setPendingOrder] = useState<Awaited<ReturnType<typeof api.getPaymentOrder>>["order"]>(null);

  useEffect(() => {
    restoreSessionFromUrl();
    setMounted(true);
    let cancelled = false;
    setPriceFailed(false);
    api.getPaymentConfig()
      .then((config) => {
        if (!cancelled) { setPriceLabel(config.priceLabel); setConfig(config); }
      })
      .catch(() => {
        if (!cancelled) { setPriceLabel(null); setPriceFailed(true); }
      });
    api.getBundleAccess().then(value => { if (!cancelled) setBundleAccess(value); }).catch(() => {});
    api.getPaymentOrder(analysisId).then(value => { if (!cancelled) setPendingOrder(value.order); }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [priceAttempt, analysisId]);

  async function createCheckout(product: "REPORT" | "STARTER" = "REPORT", checkoutCurrency: "eur" | "rub" = currency) {
    setBusy(true);
    setMessage("");
    const normalizedPromoCode = promoCode.trim();
    try {
      const session = await api.createCheckoutSession(analysisId, product === "REPORT" ? normalizedPromoCode : undefined, product, product === "STARTER" ? checkoutCurrency : undefined);
      if (session.amount === 0) setMessage(text.openedByPromo);
      window.location.assign(session.url);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : text.startFailed);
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
      <h1 className="ub flow-title">{text.title}</h1>
      <p className="muted flow-copy">{text.subtitle}</p>

      <div className="payment-price-card card cyan-border">
        <div className="ub cyan">{pendingOrder?.priceLabel ?? priceLabel ?? (priceFailed ? text.priceUnavailable : text.priceLoading)}</div>
        {priceFailed && <button type="button" className="button secondary" onClick={() => setPriceAttempt(value => value + 1)}><RefreshCw size={16} />{text.retryPrice}</button>}
        <p className="muted">{pendingOrder?.productCode === "STARTER" ? (en ? "Your existing bundle order. Price and contents are reserved." : "Ваш ранее созданный пакет. Цена и состав зафиксированы.") : (en ? "One full report. Stripe: cards issued outside Russia and Belarus." : "Один полный отчёт. Stripe: карты, выпущенные вне России и Беларуси.")}</p>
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
              {siteText.report.free.premiumBenefits.map((item) => <div key={item}>{item}</div>)}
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
        <p className="muted">{text.promoHint}</p>
      </div>

      <div className="card secure-payment-note">
        <div className="secure-copy">
          <Lock size={15} />
          <span>{en ? "Payment details are handled by the selected payment provider. ORKEN does not store your card number or CVC." : "Платёжные данные обрабатывает выбранный платёжный провайдер. ORKEN не хранит номер карты и CVC."}</span>
        </div>
      </div>

      {!pendingOrder && <button className="button" data-testid="checkout-button" onClick={() => createCheckout()} disabled={!mounted || busy || !priceLabel}>
        <CreditCard size={18} /> {busy ? text.busy : `${en ? "Open full report" : "Открыть полный отчёт"} · ${priceLabel ?? ""}`}
      </button>}
      {pendingOrder && <section className="card stack cyan-border" data-testid="resume-payment">
        <h2>{en ? "Continue your payment" : "Продолжить оплату"}</h2>
        <p>{pendingOrder.bundleName ?? (en ? "Full report" : "Полный отчёт")} · {pendingOrder.priceLabel}</p>
        {pendingOrder.productCode === "STARTER" && <p>{en ? "Navigator months / repeat diagnostics" : "Месяцев Навигатора / повторных диагностик"}: {pendingOrder.navigatorMonths} / {pendingOrder.repeatDiagnostics}</p>}
        <button className="button" disabled={busy} onClick={() => createCheckout(pendingOrder.productCode === "STARTER" ? "STARTER" : "REPORT", pendingOrder.currency === "rub" ? "rub" : "eur")}>{en ? "Resume existing checkout" : "Вернуться к созданной оплате"}</button>
      </section>}
      {!pendingOrder && Boolean(bundleAccess?.remainingDiagnostics) && <section className="card stack cyan-border" data-testid="included-diagnostic">
        <h2>{en ? "Included repeat diagnostic" : "Повторная диагностика из пакета"}</h2>
        <p>{en ? "Available" : "Доступно"}: {bundleAccess?.remainingDiagnostics}</p>
        <button className="button" disabled={busy} onClick={claimIncludedReport}>{en ? "Use included diagnostic" : "Использовать диагностику из пакета"}</button>
      </section>}
      {!pendingOrder && config?.starterBundle?.enabled && <section className="card stack cyan-border" data-testid="starter-bundle">
        <h2>{en ? config.starterBundle.nameEn : config.starterBundle.nameRu}</h2>
        <ul>
          <li>{en ? "Full report for this diagnostic" : "Полный отчёт по этой диагностике"}</li>
          <li>{en ? "Navigator access, months" : "Доступ к Навигатору, месяцев"}: {config.starterBundle.navigatorMonths}</li>
          <li>{en ? "Repeat full diagnostics during access" : "Повторные полные диагностики в период доступа"}: {config.starterBundle.repeatDiagnostics}</li>
        </ul>
        <label className="stack"><span>{en ? "Payment currency" : "Валюта оплаты"}</span>
          <select className="input" value={currency} disabled={busy} onChange={event => setCurrency(event.target.value as "eur" | "rub")}>
            <option value="eur">{config.starterBundle.eurLabel}</option><option value="rub">{config.starterBundle.rubLabel}</option>
          </select>
        </label>
        <p className="muted">{en ? "One-time BetaTransfer payment, no automatic renewal. Available worldwide where supported by the payment provider. Methods, limits, local-currency conversion and the final amount are shown at checkout." : "Разовая оплата через BetaTransfer, без автопродления. Пакет доступен не только в России. Способы оплаты, ограничения, конвертация в местную валюту и итоговая сумма показываются на платёжной странице."}</p>
        {bundleAccess?.authenticated
          ? <button className="button" disabled={busy || !config.starterBundle.checkoutAvailable} onClick={() => createCheckout("STARTER")}>{en ? "Buy bundle" : "Купить пакет"} · {currency === "eur" ? config.starterBundle.eurLabel : config.starterBundle.rubLabel}</button>
          : <Link className="button secondary" href={`/login?next=${encodeURIComponent(`/pay/${analysisId}`)}`}>{en ? "Sign in to buy the bundle" : "Войти для покупки пакета"}</Link>}
        {!config.starterBundle.checkoutAvailable && <p role="status">{en ? "Bundle payments are temporarily unavailable." : "Оплата пакета временно недоступна."}</p>}
      </section>}
      <p className="legal-inline-links">
        {uiText(" Нажимая кнопку оплаты, вы принимаете ")}<Link href="/offer" target="_blank">{uiText("публичную оферту")}</Link> {uiText(" и соглашаетесь с ")}<Link href="/privacy" target="_blank">{uiText("политикой конфиденциальности")}</Link>.
      </p>
      {message && <div className="card">{message}</div>}
      <Link className="button secondary" href={`/report/${analysisId}/free`}>{text.backToFree}</Link>
    </div>
  );
}
