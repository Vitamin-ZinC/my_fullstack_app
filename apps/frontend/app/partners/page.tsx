"use client";
import { uiText, getFormatLocale, useUiLocale } from "@/lib/locale";


import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  CircleCheckBig,
  ClipboardList,
  Copy,
  CreditCard,
  HandCoins,
  Info,
  Link2,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  UserPlus,
  UserRound,
  WalletCards,
  X
} from "lucide-react";
import type {
  PartnerPortalDashboard,
  PartnerPortalIdentity,
  PartnerPortalLedgerResponse,
  PartnerPortalPayoutsResponse,
  PartnerPortalSessionResponse
} from "@levelup/contracts";
import { partnerPortalApi } from "@/lib/api";
import { OrkenGuide } from "@/components/OrkenGuide";
import { PartnerCommissionTerms, CommissionSummary } from "@/components/PartnerCommissionTerms";
import { useSiteText } from "@/lib/useSiteText";

type Tab = "overview" | "links" | "offers" | "results" | "finances" | "profile";
type DataRecord = Record<string, unknown>;
type OfferKind = "paid_service" | "qualified_lead" | "portfolio_credit" | "reward_trial" | "manual_deal";
type OfferSurface = "rewards_tab" | "milestone_modal" | "home_module" | "admin_recommendation";
type OfferForm = { offer: string; kind: OfferKind; surface: OfferSurface; price: string; cap: string; partnerPayoutCents: string };

function defaultOfferForm(): OfferForm { return {
  offer: "",
  kind: "qualified_lead",
  surface: "rewards_tab",
  price: "120",
  cap: uiText("25 в месяц"),
  partnerPayoutCents: "0"
}; }

function tabs(): Array<{ id: Tab; label: string; icon: typeof BarChart3 }> { return [
  { id: "overview", label: uiText("Главная"), icon: BarChart3 },
  { id: "links", label: uiText("Мои ссылки"), icon: Link2 },
  { id: "offers", label: uiText("Предложения"), icon: HandCoins },
  { id: "results", label: uiText("Результаты"), icon: ClipboardList },
  { id: "finances", label: uiText("Финансы"), icon: WalletCards },
  { id: "profile", label: uiText("Профиль"), icon: UserRound }
]; }

function tabDescriptions(): Record<Tab, string> { return {
  overview: uiText("Что сделать сейчас и как работает ваша партнёрская программа."),
  links: uiText("Создавайте отдельную ссылку для каждого канала и делитесь ею."),
  offers: uiText("Предлагайте пользователям Orken свои услуги и бонусы."),
  results: uiText("Регистрации и оплаты, пришедшие по вашим ссылкам."),
  finances: uiText("Начисленные комиссии и статусы выплат."),
  profile: uiText("Данные аккаунта и статус доступа к программе.")
}; }

function makeIdempotencyKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function asRecord(value: unknown): DataRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as DataRecord : {};
}

function asRows(value: unknown) {
  if (Array.isArray(value)) return value.map(asRecord);
  const record = asRecord(value);
  for (const key of ["items", "entries", "rows", "data", "payouts", "ledger"]) {
    if (Array.isArray(record[key])) return record[key].map(asRecord);
  }
  return [] as DataRecord[];
}

function readValue(record: DataRecord, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return null;
}

function textValue(value: unknown) {
  if (typeof value === "number") return new Intl.NumberFormat(getFormatLocale()).format(value);
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? uiText("Да") : uiText("Нет");
  return "—";
}

function displayReference(value: unknown) {
  const text = String(value ?? "").trim();
  if (!text) return uiText("Пользователь Orken");
  if (text.includes("@") || text.length <= 24) return text;
  return `${text.slice(0, 8)}…${text.slice(-4)}`;
}

function customerLabel(row: DataRecord) {
  return displayReference(readValue(row, [
    "customerName", "customer_name", "displayName", "display_name", "email", "customerEmail", "customer_email",
    "customerRef", "customer_ref", "userRef", "user_ref", "clientRef", "client_ref", "customerId", "customer_id"
  ]));
}

function formatPartnerDate(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number" && !(value instanceof Date)) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return textValue(value);
  return new Intl.DateTimeFormat(getFormatLocale(), { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function currencyCode(row: DataRecord) {
  const value = readValue(row, ["currency", "currencyCode", "currency_code"]);
  return typeof value === "string" && /^[a-z]{3}$/i.test(value) ? value.toUpperCase() : null;
}

function formatMoney(row: DataRecord, kind: "payment" | "commission") {
  const currency = currencyCode(row);
  const minorKeys = kind === "payment"
    ? ["amountCents", "amount_cents", "grossAmountCents", "gross_amount_cents", "amountMinor", "amount_minor"]
    : ["commissionCents", "commission_cents", "rewardCents", "reward_cents", "commissionMinor", "commission_minor"];
  const regularKeys = kind === "payment"
    ? ["amount", "amountText", "amount_text", "grossAmount", "gross_amount"]
    : ["commission", "commissionAmount", "commission_amount", "reward", "rewardAmount", "reward_amount"];
  const minorValue = readValue(row, minorKeys);
  if (typeof minorValue === "number" && Number.isFinite(minorValue)) {
    if (!currency) return uiText("{v0} в мин. ед.", { v0: new Intl.NumberFormat(getFormatLocale()).format(minorValue) });
    return new Intl.NumberFormat(getFormatLocale(), { style: "currency", currency }).format(minorValue / 100);
  }
  const value = readValue(row, regularKeys);
  if (typeof value === "number" && Number.isFinite(value) && currency) {
    return new Intl.NumberFormat(getFormatLocale(), { style: "currency", currency }).format(value);
  }
  return textValue(value);
}

function sourceLabel(row: DataRecord) {
  return textValue(readValue(row, ["campaign", "channel", "source", "referralCode", "referral_code", "linkName", "link_name"]));
}

function registrationDate(row: DataRecord) {
  return formatPartnerDate(readValue(row, ["registeredAt", "registered_at", "signupAt", "signup_at", "occurredAt", "occurred_at", "createdAt", "created_at", "date"]));
}

function paymentDate(row: DataRecord) {
  return formatPartnerDate(readValue(row, ["paidAt", "paid_at", "conversionAt", "conversion_at", "occurredAt", "occurred_at", "createdAt", "created_at", "date"]));
}

function registrationMatchKeys(row: DataRecord) {
  const keys = new Set<string>();
  for (const key of ["customerRef", "customer_ref", "userRef", "user_ref", "clientRef", "client_ref", "customerId", "customer_id", "userId", "user_id"]) {
    const value = row[key];
    if (typeof value === "string" && value) keys.add(`customer:${value}`);
  }
  const id = readValue(row, ["registrationId", "registration_id", "leadId", "lead_id", "id"]);
  if (typeof id === "string" && id) keys.add(`registration:${id}`);
  return keys;
}

function paymentMatchKeys(row: DataRecord) {
  const keys = new Set<string>();
  for (const key of ["customerRef", "customer_ref", "userRef", "user_ref", "clientRef", "client_ref", "customerId", "customer_id", "userId", "user_id"]) {
    const value = row[key];
    if (typeof value === "string" && value) keys.add(`customer:${value}`);
  }
  const registrationId = readValue(row, ["registrationId", "registration_id", "leadId", "lead_id"]);
  if (typeof registrationId === "string" && registrationId) keys.add(`registration:${registrationId}`);
  return keys;
}

function findRegistrationPayment(registration: DataRecord, payments: DataRecord[]) {
  const registrationKeys = registrationMatchKeys(registration);
  if (registrationKeys.size === 0) return null;
  return payments.find((payment) => [...paymentMatchKeys(payment)].some((key) => registrationKeys.has(key))) ?? null;
}

function rowTitle(row: DataRecord) {
  return textValue(readValue(row, ["title", "offer", "name", "label", "channel", "id"]));
}

function referralSourceTitle(row: DataRecord) {
  const value = rowTitle(row);
  if (!/^https?:\/\//i.test(value)) return value;
  try {
    return new URL(value).hostname.replace(/^www\./i, "");
  } catch {
    return value;
  }
}

function numericText(value: unknown) {
  const match = String(value ?? "").replace(/\s+/g, "").match(/\d+/);
  return match?.[0] ?? "";
}

function xpPriceLabel(value: unknown) {
  const amount = numericText(value);
  return amount ? `${amount} XP` : textValue(value);
}

function looksLikeUrl(value: string) {
  return /^(?:https?:\/\/|www\.)/i.test(value) || /^[a-z0-9.-]+\.[a-z]{2,}(?:\/|$)/i.test(value);
}

function rowStatus(row: DataRecord) {
  const reviewStatus = textValue(readValue(row, ["reviewStatus", "review_status"])).toUpperCase();
  if (reviewStatus === "CHANGES_REQUESTED") return "REJECTED";
  return textValue(readValue(row, ["status", "state"]));
}

function offerKind(value: unknown): OfferKind {
  return ["paid_service", "qualified_lead", "portfolio_credit", "reward_trial", "manual_deal"].includes(String(value))
    ? value as OfferKind
    : "qualified_lead";
}

function offerSurface(value: unknown): OfferSurface {
  return ["rewards_tab", "milestone_modal", "home_module", "admin_recommendation"].includes(String(value))
    ? value as OfferSurface
    : "rewards_tab";
}

function rowId(row: DataRecord) {
  const value = readValue(row, ["id", "offerId", "placementId", "placement_id"]);
  return typeof value === "string" ? value : null;
}

function statusCopy(status: string) {
  const normalized = status.toUpperCase();
  if (normalized === "APPROVED" || normalized === "PUBLISHED") return { label: uiText("Одобрено"), tone: "approved" };
  if (normalized === "REGISTERED") return { label: uiText("Зарегистрирован"), tone: "approved" };
  if (["SUCCEEDED", "COMPLETED", "CONFIRMED", "CONVERTED"].includes(normalized)) return { label: uiText("Подтверждено"), tone: "approved" };
  if (normalized === "ACTIVE") return { label: uiText("Активна"), tone: "approved" };
  if (normalized === "PAID") return { label: uiText("Выплачено"), tone: "approved" };
  if (normalized === "AVAILABLE") return { label: uiText("Доступно"), tone: "approved" };
  if (normalized === "NEW") return { label: uiText("Новый"), tone: "pending" };
  if (normalized === "PENDING" || normalized === "PROCESSING") return { label: uiText("Ожидает"), tone: "pending" };
  if (normalized === "REJECTED") return { label: uiText("Нужны изменения"), tone: "rejected" };
  if (normalized === "REFUNDED" || normalized === "REVERSED") return { label: uiText("Возврат"), tone: "rejected" };
  if (["FAILED", "CANCELLED", "CANCELED"].includes(normalized)) return { label: uiText("Не завершено"), tone: "rejected" };
  if (normalized === "SUSPENDED") return { label: uiText("Доступ приостановлен"), tone: "suspended" };
  if (normalized === "DRAFT") return { label: uiText("Черновик"), tone: "draft" };
  return { label: uiText("На проверке"), tone: "pending" };
}

function paymentStatusCopy(status: string) {
  const normalized = status.toUpperCase();
  if (["PAID", "SUCCEEDED", "COMPLETED", "CONFIRMED", "CONVERTED"].includes(normalized)) {
    return { label: uiText("Оплачено"), tone: "approved" };
  }
  return statusCopy(status);
}

function metricsFromDashboard(dashboard: PartnerPortalDashboard | null) {
  const metrics = dashboard?.metrics ?? {};
  return [
    { label: uiText("Переходы по ссылкам"), value: readValue(metrics, ["clicks", "linkClicks", "link_clicks"]) },
    { label: uiText("Новые пользователи"), value: readValue(metrics, ["signups", "registrations", "leads"]) },
    { label: uiText("Оплаты"), value: readValue(metrics, ["paidConversions", "paid_conversions", "payments", "conversions"]) },
    { label: uiText("Начислено"), value: readValue(metrics, ["earned", "accrued", "ledgerBalance", "ledger_balance"]) },
    { label: uiText("Выплаты в ожидании"), value: readValue(metrics, ["pendingPayouts", "pending_payouts", "payoutsPending", "payouts_pending"]) },
    { label: uiText("Выплачено"), value: readValue(metrics, ["paidPayouts", "paid_payouts", "payoutsPaid", "payouts_paid"]) }
  ];
}

export default function PartnersPage() {
  useUiLocale();
  const guideText = useSiteText().guide;
  const [portalSession, setPortalSession] = useState<PartnerPortalSessionResponse | null>(null);
  const [dashboard, setDashboard] = useState<PartnerPortalDashboard | null>(null);
  const [ledger, setLedger] = useState<PartnerPortalLedgerResponse | null>(null);
  const [payouts, setPayouts] = useState<PartnerPortalPayoutsResponse | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [registerKey, setRegisterKey] = useState(makeIdempotencyKey);
  const [authForm, setAuthForm] = useState({ email: "", password: "", displayName: "", accountName: "", accountType: "organization" as "organization" | "individual" });
  const [linkName, setLinkName] = useState("");
  const [offerForm, setOfferForm] = useState<OfferForm>(defaultOfferForm());
  const [editingOfferId, setEditingOfferId] = useState<string | null>(null);

  const loadPortal = useCallback(async (options?: { initial?: boolean }) => {
    setLoading(true);
    setError("");
    try {
      const [me, nextDashboard, nextLedger, nextPayouts] = await Promise.all([
        partnerPortalApi.me(),
        partnerPortalApi.dashboard(),
        partnerPortalApi.ledger(),
        partnerPortalApi.payouts()
      ]);
      setPortalSession(me);
      setDashboard(nextDashboard);
      setLedger(nextLedger.ledger);
      setPayouts(nextPayouts.payouts);
    } catch (nextError) {
      const message = nextError instanceof Error ? nextError.message : uiText("Не удалось загрузить кабинет");
      if (/login required|session expired|401/i.test(message)) {
        setPortalSession(null);
        setDashboard(null);
      } else if (!options?.initial) {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPortal({ initial: true });
  }, [loadPortal]);

  const identity = portalSession?.partner ?? dashboard?.partner ?? null;
  const status = statusCopy(identity?.status ?? "PENDING_REVIEW");
  const metrics = useMemo(() => metricsFromDashboard(dashboard), [dashboard]);
  const partnerId = identity?.partnerCorePartnerId;

  useEffect(() => {
    if (!partnerId || loading || submitting || !["overview", "links", "results"].includes(tab)) return;
    let active = true;
    let pending = false;
    let lastAttempt = 0;
    const refresh = async () => {
      if (document.visibilityState !== "visible" || pending || Date.now() - lastAttempt < 5000) return;
      pending = true;
      lastAttempt = Date.now();
      try {
        const fresh = await partnerPortalApi.dashboard();
        if (active && fresh.partner.partnerCorePartnerId === partnerId) setDashboard(fresh);
      } catch {
        // Keep the last confirmed figures if a background refresh is unavailable.
      } finally { pending = false; }
    };
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [partnerId, loading, submitting, tab]);

  const navigate = useCallback((nextTab: Tab) => {
    setTab(nextTab);
    setError("");
    setNotice("");
  }, []);

  async function submitAuth(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    if (authMode === "register") {
      if (authForm.displayName.trim().length < 2 || authForm.displayName.trim().length > 160) {
        setError(uiText("Имя должно содержать от 2 до 160 символов."));
        return;
      }
      if (authForm.accountName.trim().length < 2 || authForm.accountName.trim().length > 180) {
        setError(uiText("Название практики или аккаунта должно содержать от 2 до 180 символов."));
        return;
      }
    }
    setSubmitting(true);
    setError("");
    try {
      const response = authMode === "register"
        ? await partnerPortalApi.register({ ...authForm, email: authForm.email.trim(), displayName: authForm.displayName.trim(), accountName: authForm.accountName.trim(), idempotencyKey: registerKey })
        : await partnerPortalApi.login({ email: authForm.email.trim(), password: authForm.password });
      setPortalSession(response);
      setRegisterKey(makeIdempotencyKey());
      await loadPortal();
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : uiText("Не удалось продолжить"));
    } finally {
      setSubmitting(false);
    }
  }

  async function logout() {
    setSubmitting(true);
    try {
      await partnerPortalApi.logout();
      setPortalSession(null);
      setDashboard(null);
      setLedger(null);
      setPayouts(null);
      setNotice("");
      setTab("overview");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : uiText("Не удалось завершить сессию"));
    } finally {
      setSubmitting(false);
    }
  }

  async function createLink(event: React.FormEvent) {
    event.preventDefault();
    if (!linkName.trim()) return;
    if (looksLikeUrl(linkName.trim())) {
      setError(uiText("Введите короткое название источника, например «Instagram». Адрес страницы вставлять не нужно."));
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const result = await partnerPortalApi.createReferralLink({ channel: linkName.trim(), idempotencyKey: makeIdempotencyKey() });
      const link = asRecord(result.link);
      const url = readValue(link, ["url", "href", "referralUrl", "referral_url"]);
      setNotice(typeof url === "string" ? uiText("Ссылка создана.") : uiText("Ссылка создана и появится после обновления данных."));
      setLinkName("");
      await loadPortal();
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : uiText("Не удалось создать ссылку"));
    } finally {
      setSubmitting(false);
    }
  }

  async function saveOffer(event: React.FormEvent) {
    event.preventDefault();
    const xpPrice = Number(offerForm.price);
    if (!Number.isInteger(xpPrice) || xpPrice < 1) {
      setError(uiText("Укажите стоимость предложения целым числом XP."));
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const payload = {
        offer: offerForm.offer,
        kind: offerForm.kind,
        surface: offerForm.surface,
        price: `${xpPrice} Orken Points`,
        cap: offerForm.cap,
        partnerPayoutCents: Number(offerForm.partnerPayoutCents) || 0,
        idempotencyKey: makeIdempotencyKey()
      };
      if (editingOfferId) {
        await partnerPortalApi.updateOffer(editingOfferId, payload);
        setNotice(uiText("Изменения предложения сохранены."));
      } else {
        await partnerPortalApi.createOffer(payload);
        setNotice(uiText("Предложение сохранено как черновик."));
      }
      setOfferForm(defaultOfferForm());
      setEditingOfferId(null);
      await loadPortal();
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : uiText("Не удалось сохранить предложение"));
    } finally {
      setSubmitting(false);
    }
  }

  function editOffer(offer: DataRecord) {
    const id = rowId(offer);
    if (!id) return;
    setEditingOfferId(id);
    setOfferForm({
      offer: String(readValue(offer, ["offer", "title"]) ?? ""),
      kind: offerKind(readValue(offer, ["kind"])),
      surface: offerSurface(readValue(offer, ["surface"])),
      price: numericText(readValue(offer, ["price", "price_label"])),
      cap: String(readValue(offer, ["cap", "cap_label"]) ?? ""),
      partnerPayoutCents: String(readValue(offer, ["partnerPayoutCents", "partner_payout_cents"]) ?? "0")
    });
    setError("");
    setNotice("");
  }

  function cancelOfferEdit() {
    setEditingOfferId(null);
    setOfferForm(defaultOfferForm());
  }

  async function submitOfferReview(offerId: string) {
    setSubmitting(true);
    setError("");
    try {
      await partnerPortalApi.submitOfferReview(offerId, makeIdempotencyKey());
      setNotice(uiText("Предложение отправлено на модерацию."));
      await loadPortal();
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : uiText("Не удалось отправить предложение"));
    } finally {
      setSubmitting(false);
    }
  }

  async function copyLink(value: unknown) {
    if (typeof value !== "string" || !value) return;
    try {
      await navigator.clipboard.writeText(value);
      setNotice(uiText("Ссылка скопирована."));
    } catch {
      setError(uiText("Не удалось скопировать ссылку"));
    }
  }

  if (!loading && !portalSession) {
    return (
      <main className="partner-auth-page">
        <section className="partner-auth-shell" aria-labelledby="partner-auth-title">
          <a className="partner-brand" href="/">ORKEN.LIFE</a>
          <div className="partner-auth-copy">
            <span className="partner-eyebrow">{uiText("Партнёрская программа")}</span>
            <h1 id="partner-auth-title">{uiText("Кабинет партнёра")}</h1>
            <p>{uiText("Ссылки, новые пользователи, оплаты и вознаграждения по программе Orken.")}</p>
          </div>
          <div className="partner-auth-tabs" role="tablist" aria-label={uiText("Доступ к кабинету")}>
            <button className={authMode === "login" ? "active" : ""} onClick={() => setAuthMode("login")} type="button">{uiText("Войти")}</button>
            <button className={authMode === "register" ? "active" : ""} onClick={() => setAuthMode("register")} type="button">{uiText("Стать партнёром")}</button>
          </div>
          <form className="partner-auth-form" onSubmit={submitAuth}>
            {authMode === "register" && <>
              <label>{uiText("Ваше имя")}<input value={authForm.displayName} onChange={(event) => setAuthForm({ ...authForm, displayName: event.target.value })} minLength={2} maxLength={160} onInvalid={() => setError(uiText("Имя должно содержать от 2 до 160 символов."))} required autoComplete="name" /></label>
              <label>{uiText("Название аккаунта")}<input value={authForm.accountName} onChange={(event) => setAuthForm({ ...authForm, accountName: event.target.value })} minLength={2} maxLength={180} onInvalid={() => setError(uiText("Название практики или аккаунта должно содержать от 2 до 180 символов."))} required autoComplete="organization" /></label>
              <label>{uiText("Тип аккаунта")}<select value={authForm.accountType} onChange={(event) => setAuthForm({ ...authForm, accountType: event.target.value as "organization" | "individual" })}><option value="organization">{uiText("Компания")}</option><option value="individual">{uiText("Частный партнёр")}</option></select></label>
            </>}
            <label>Email<input value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} type="email" maxLength={320} required autoComplete="email" /></label>
            <label>{uiText("Пароль")}<input value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} type="password" maxLength={256} required minLength={authMode === "register" ? 12 : undefined} autoComplete={authMode === "register" ? "new-password" : "current-password"} /></label>
            {error && <p className="partner-form-error" role="alert">{error}</p>}
            <button className="partner-primary-button" disabled={submitting} type="submit"><LogIn size={17} />{submitting ? uiText("Проверяем...") : authMode === "register" ? uiText("Создать кабинет") : uiText("Войти в кабинет")}</button>
          </form>
          <p className="partner-auth-note"><ShieldCheck size={15} /> {uiText(" Учётная запись хранится в общей партнёрской системе студии.")}</p>
        </section>
      </main>
    );
  }

  return (
    <main className="partner-portal">
      {identity && <OrkenGuide context="partner" scope={identity.partnerCorePartnerId} message={status.tone === "approved" ? guideText.partner : guideText.partnerReview} suspended={submitting} actions={status.tone === "approved" ? [
        { label: guideText.results, onClick: () => navigate("results") },
        { label: guideText.links, onClick: () => navigate("links") }
      ] : [{ label: guideText.status, onClick: () => navigate("profile") }]} />}
      <aside className="partner-sidebar">
        <a className="partner-brand" href="/">ORKEN.LIFE</a>
        <div className="partner-user-summary">
          <div className="partner-avatar">{(identity?.displayName ?? identity?.accountName ?? "P").slice(0, 1).toUpperCase()}</div>
          <div><strong>{identity?.accountName ?? identity?.displayName ?? uiText("Партнёр")}</strong><span className={`partner-status ${status.tone}`}>{status.label}</span></div>
        </div>
        <nav className="partner-nav" aria-label={uiText("Разделы кабинета")}>
          {tabs().map((item) => {
            const Icon = item.icon;
            return <button className={tab === item.id ? "active" : ""} key={item.id} onClick={() => navigate(item.id)} type="button"><Icon size={17} />{item.label}</button>;
          })}
        </nav>
        <button className="partner-logout" onClick={logout} disabled={submitting} type="button"><LogOut size={16} />{uiText("Выйти")}</button>
      </aside>

      <section className="partner-main">
        <header className="partner-header">
          <div>
            <span className="partner-eyebrow">{uiText("Orken · партнёрская программа")}</span>
            <h1>{tabs().find((item) => item.id === tab)?.label}</h1>
            <p className="partner-header-copy">{tabDescriptions()[tab]}</p>
          </div>
          <button className="partner-icon-button" onClick={() => void loadPortal()} disabled={loading || submitting} type="button" title={uiText("Обновить данные")} aria-label={uiText("Обновить данные")}><RefreshCw size={18} /></button>
        </header>

        {error && <p className="partner-inline-error" role="alert">{error}</p>}
        {notice && <p className="partner-notice"><CheckCircle2 size={17} />{notice}</p>}
        {identity && status.tone !== "approved" && <section className={`partner-review-banner ${status.tone}`}><ShieldCheck size={20} /><div><strong>{status.label}</strong><span>{status.tone === "rejected" ? uiText("Проверьте комментарии модератора и обновите предложение перед повторной отправкой.") : uiText("Доступ к данным сохранён. Публикация ссылок и предложений станет доступна после одобрения.")}</span></div></section>}

        {(tab === "overview" || tab === "profile") && <PartnerCommissionTerms terms={dashboard?.commissionTerms ?? portalSession?.commissionTerms} partnerAccountId={identity?.partnerCorePartnerId} />}
        {tab === "overview" && <Overview metrics={metrics} dashboard={dashboard} onNavigate={navigate} />}
        {tab === "links" && <LinksSection links={dashboard?.referralLinks ?? []} commissionTerms={dashboard?.commissionTerms} linkName={linkName} setLinkName={setLinkName} submitting={submitting} onCreate={createLink} onCopy={copyLink} />}
        {tab === "offers" && <OffersSection offers={dashboard?.offers ?? []} form={offerForm} setForm={setOfferForm} editingOfferId={editingOfferId} submitting={submitting} onSave={saveOffer} onEdit={editOffer} onCancelEdit={cancelOfferEdit} onReview={submitOfferReview} />}
        {tab === "results" && <ActivitySection dashboard={dashboard} />}
        {tab === "finances" && <FinancesSection ledger={asRows(ledger)} payouts={asRows(payouts)} dashboard={dashboard} />}
        {tab === "profile" && <ProfileSection identity={identity} expiresAt={portalSession?.expiresAt} />}
      </section>
    </main>
  );
}

function Overview({ metrics, dashboard, onNavigate }: {
  metrics: Array<{ label: string; value: unknown }>;
  dashboard: PartnerPortalDashboard | null;
  onNavigate: (tab: Tab) => void;
}) {
  useUiLocale();
  const links = dashboard?.referralLinks.length ?? 0;
  const offers = dashboard?.offers.length ?? 0;
  const primaryMetrics = metrics.slice(0, 4);
  const registrations = Number(metrics[1]?.value) || 0;
  const paidConversions = Number(metrics[2]?.value) || 0;
  const steps = [
    { done: links > 0, title: uiText("Создайте партнёрскую ссылку"), copy: uiText("Отдельная ссылка поможет понять, откуда приходят пользователи."), action: uiText("Создать ссылку"), tab: "links" as Tab },
    { done: registrations > 0, title: uiText("Поделитесь ссылкой"), copy: uiText("Разместите её в Telegram, соцсетях, рассылке или на своём сайте."), action: uiText("Открыть ссылки"), tab: "links" as Tab },
    { done: paidConversions > 0, title: uiText("Следите за результатом"), copy: uiText("Регистрации и оплаты автоматически появятся в кабинете."), action: uiText("Смотреть результаты"), tab: "results" as Tab }
  ];

  return <div className="partner-section-stack">
    <section className="partner-panel partner-start-panel">
      <div className="partner-start-copy">
        <span className="partner-eyebrow">{uiText("Начните отсюда")}</span>
        <h2>{uiText("Привлекайте пользователей Orken и получайте вознаграждение")}</h2>
        <p>{uiText("Создайте ссылку, поделитесь ею и отслеживайте регистрации, оплаты и начисления в одном месте.")}</p>
        <div className="partner-start-actions">
          <button className="partner-primary-button" onClick={() => onNavigate("links")} type="button"><Link2 size={17} />{uiText("Создать ссылку")}</button>
          <button className="partner-secondary-button" onClick={() => onNavigate("results")} type="button">{uiText("Посмотреть результаты")}<ArrowRight size={16} /></button>
        </div>
      </div>
      <div className="partner-start-facts" aria-label={uiText("Состояние программы")}>
        <strong>{links}</strong><span>{uiText("активных ссылок")}</span>
        <strong>{offers}</strong><span>{uiText("предложений")}</span>
      </div>
    </section>

    <section className="partner-metric-grid partner-metric-grid-primary">
      {primaryMetrics.map((metric) => <article className="partner-metric" key={metric.label}><span>{metric.label}</span><strong>{textValue(metric.value)}</strong></article>)}
    </section>

    <section className="partner-panel">
      <div className="partner-panel-head"><div><h2>{uiText("Как начать")}</h2><p>{uiText("Три шага от ссылки до первого вознаграждения.")}</p></div></div>
      <div className="partner-journey-list">
        {steps.map((step, index) => <div className={`partner-journey-step ${step.done ? "done" : ""}`} key={step.title}>
          <span className="partner-step-marker">{step.done ? <CircleCheckBig size={18} /> : index + 1}</span>
          <div><strong>{step.title}</strong><p>{step.copy}</p></div>
          <button className="partner-text-button" onClick={() => onNavigate(step.tab)} type="button">{step.action}<ArrowRight size={15} /></button>
        </div>)}
      </div>
    </section>

    <section className="partner-panel partner-finance-preview">
      <div><span className="partner-eyebrow">{uiText("Вознаграждение")}</span><h2>{textValue(metrics[3]?.value)}</h2><p>{uiText("Всего начислено по программе Orken.")}</p></div>
      <div className="partner-finance-preview-values">
        <span>{uiText("Ожидает выплаты")}<strong>{textValue(metrics[4]?.value)}</strong></span>
        <span>{uiText("Уже выплачено")}<strong>{textValue(metrics[5]?.value)}</strong></span>
        <button className="partner-secondary-button" onClick={() => onNavigate("finances")} type="button">{uiText("Подробнее")}<ArrowRight size={15} /></button>
      </div>
    </section>
  </div>;
}

function LinksSection({ links, commissionTerms, linkName, setLinkName, submitting, onCreate, onCopy }: { links: DataRecord[]; commissionTerms?: PartnerPortalDashboard["commissionTerms"]; linkName: string; setLinkName: (value: string) => void; submitting: boolean; onCreate: (event: React.FormEvent) => Promise<void>; onCopy: (value: unknown) => Promise<void> }) {
  useUiLocale();
  return <div className="partner-section-stack">
    <section className="partner-panel partner-link-create-panel">
      <div className="partner-panel-head">
        <div><h2>{uiText("Создать новую ссылку")}</h2><p>{uiText("Назовите источник, где будете размещать ссылку. Это название увидите только вы.")}</p></div>
      </div>
      <form className="partner-inline-form" onSubmit={onCreate}>
        <label className="partner-field-label">
          {uiText(" Название источника ")}<input value={linkName} onChange={(event) => setLinkName(event.target.value)} placeholder={uiText("Например: Telegram, Instagram или сайт")} maxLength={60} required />
        </label>
        <button className="partner-primary-button" disabled={submitting} type="submit"><Plus size={17} />{uiText("Создать ссылку")}</button>
      </form>
      <p className="partner-field-help">{uiText("Введите только короткое название. Не вставляйте сюда адрес профиля или сайта: готовую ссылку Orken создаст автоматически.")}</p>
    </section>

    <section className="partner-panel">
      <div className="partner-panel-head"><div><h2>{uiText("Готовые ссылки")}</h2><p>{uiText("Используйте отдельную ссылку для каждого канала, чтобы сравнивать результат.")}</p></div></div>
      <div className="partner-row-list">{links.length === 0 ? <EmptyState text={uiText("Пока нет ссылок. Создайте первую ссылку выше.")} /> : links.map((link, index) => {
        const url = readValue(link, ["url", "href", "referralUrl", "referral_url"]);
        const clicks = readValue(link, ["clicks", "linkClicks", "link_clicks"]);
        const status = statusCopy(rowStatus(link));
        const terms = commissionTerms?.referralLinks.filter(term => term.referralLinkId === rowId(link));
        return <article className="partner-row" key={rowId(link) ?? index}>
          <div><strong>{referralSourceTitle(link)}</strong><span>{typeof url === "string" ? url : uiText("Ссылка готовится")}</span>
            {clicks !== null && <span>{uiText("Переходы по ссылкам")}: {textValue(clicks)}</span>}
            {terms?.map(term => <CommissionSummary term={term} key={term.programId} />)}</div>
          <div className="partner-row-actions">
            <span className={`partner-status ${status.tone}`}>{status.label}</span>
            {typeof url === "string" && <button className="partner-secondary-button" onClick={() => void onCopy(url)} type="button"><Copy size={16} />{uiText("Скопировать")}</button>}
          </div>
        </article>;
      })}</div>
    </section>
  </div>;
}

function OffersSection({ offers, form, setForm, editingOfferId, submitting, onSave, onEdit, onCancelEdit, onReview }: {
  offers: DataRecord[];
  form: OfferForm;
  setForm: React.Dispatch<React.SetStateAction<OfferForm>>;
  editingOfferId: string | null;
  submitting: boolean;
  onSave: (event: React.FormEvent) => Promise<void>;
  onEdit: (offer: DataRecord) => void;
  onCancelEdit: () => void;
  onReview: (offerId: string) => Promise<void>;
}) {
  useUiLocale();
  return <div className="partner-section-stack">
    <section className="partner-panel">
      <div className="partner-panel-head">
        <div><h2>{uiText("Ваши предложения")}</h2><p>{uiText("После создания отправьте предложение на проверку. Одобренные предложения увидят пользователи Orken.")}</p></div>
      </div>
      <div className="partner-context-note"><Info size={17} /><span>{uiText("Предложения активируются за накопленные XP. Комиссия за приведённые оплаты Orken рассчитывается отдельно по условиям партнёрской программы.")}</span></div>
      <div className="partner-row-list">{offers.length === 0 ? <EmptyState text={uiText("Предложений пока нет. Создайте первое ниже.")} /> : offers.map((offer, index) => {
        const id = rowId(offer);
        const status = statusCopy(rowStatus(offer));
        const editable = status.tone === "draft" || status.tone === "rejected";
        return <article className="partner-row" key={id ?? index}>
          <div><strong>{rowTitle(offer)}</strong><span>{xpPriceLabel(readValue(offer, ["price", "price_label"]))}</span></div>
          <div className="partner-row-actions">
            <span className={`partner-status ${status.tone}`}>{status.label}</span>
            {id && editable && <button className="partner-icon-button" disabled={submitting} onClick={() => onEdit(offer)} type="button" title={uiText("Редактировать предложение")}><Pencil size={16} /></button>}
            {id && editable && <button className="partner-secondary-button" disabled={submitting} onClick={() => void onReview(id)} type="button"><Send size={15} />{uiText("На модерацию")}</button>}
          </div>
        </article>;
      })}</div>
    </section>

    <details className="partner-panel partner-offer-builder" open={editingOfferId ? true : undefined}>
      <summary>
        <span><Plus size={17} />{editingOfferId ? uiText("Редактировать предложение") : uiText("Создать предложение")}</span>
        <small>{editingOfferId ? uiText("Сохраните изменения и повторно отправьте на проверку") : uiText("Услуга, бонус или специальное условие для пользователей Orken")}</small>
      </summary>
      <div className="partner-offer-builder-body">
        <div className="partner-panel-head">
          <div><h2>{editingOfferId ? uiText("Редактирование предложения") : uiText("Новое предложение")}</h2><p>{uiText("Сначала оно сохранится как черновик. Вы сможете проверить данные перед отправкой на модерацию.")}</p></div>
          {editingOfferId && <button className="partner-icon-button" onClick={onCancelEdit} type="button" title={uiText("Отменить редактирование")}><X size={17} /></button>}
        </div>
        <form className="partner-offer-form" onSubmit={onSave}>
          <label>{uiText("Что вы предлагаете")}<input value={form.offer} onChange={(event) => setForm({ ...form, offer: event.target.value })} placeholder={uiText("Например: личная установочная сессия")} required /></label>
          <label>{uiText("Категория")}<select value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value as OfferKind })}><option value="qualified_lead">{uiText("Заявка на консультацию")}</option><option value="paid_service">{uiText("Платная услуга")}</option><option value="portfolio_credit">{uiText("Бонус или сертификат")}</option><option value="reward_trial">{uiText("Пробный доступ")}</option><option value="manual_deal">{uiText("Другое предложение")}</option></select></label>
          <label>{uiText("Стоимость для пользователя, XP")}<input value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} type="number" min="1" step="1" placeholder={uiText("Например: 120")} required /><small>{uiText("Пользователь сможет активировать услугу, когда накопит эту сумму. XP спишутся после подтверждения.")}</small></label>
          <label>{uiText("Сколько раз доступно")}<input value={form.cap} onChange={(event) => setForm({ ...form, cap: event.target.value })} placeholder={uiText("Например: 25 в месяц")} required /><small>{uiText("Лимит помогает не получить больше заявок, чем вы сможете обработать.")}</small></label>
          <details className="partner-advanced-options">
            <summary>{uiText("Дополнительная настройка размещения")}</summary>
            <label>{uiText("Где показать предложение")}<select value={form.surface} onChange={(event) => setForm({ ...form, surface: event.target.value as OfferSurface })}><option value="rewards_tab">{uiText("В разделе наград")}</option><option value="milestone_modal">{uiText("После достижения")}</option><option value="home_module">{uiText("На главном экране")}</option><option value="admin_recommendation">{uiText("По рекомендации команды Orken")}</option></select></label>
          </details>
          <button className="partner-primary-button" disabled={submitting} type="submit">{editingOfferId ? <Pencil size={17} /> : <Plus size={17} />}{editingOfferId ? uiText("Сохранить изменения") : uiText("Сохранить предложение")}</button>
        </form>
      </div>
    </details>
  </div>;
}

function ActivitySection({ dashboard }: { dashboard: PartnerPortalDashboard | null }) {
  useUiLocale();
  const registrationRows = dashboard?.registrations ?? dashboard?.leads ?? [];
  const paymentRows = dashboard?.payments ?? dashboard?.conversions ?? [];
  const clicks = readValue(dashboard?.metrics ?? {}, ["clicks", "linkClicks", "link_clicks"]);
  const registrations = readValue(dashboard?.metrics ?? {}, ["signups", "registrations", "leads"]) ?? registrationRows.length;
  const payments = readValue(dashboard?.metrics ?? {}, ["paidConversions", "paid_conversions", "payments", "conversions"]) ?? paymentRows.length;
  return <div className="partner-section-stack">
    <section className="partner-panel">
      <div className="partner-panel-head"><div><h2>{uiText("Путь пользователя")}</h2><p>{uiText("Здесь видно, сколько людей перешло по ссылке, зарегистрировалось и оплатило продукт Orken.")}</p></div></div>
      <div className="partner-funnel" aria-label={uiText("Воронка партнёрской программы")}>
        <span><small>{uiText("1. Перешли по ссылке")}</small><strong>{textValue(clicks)}</strong></span>
        <ArrowRight size={18} />
        <span><small>{uiText("2. Зарегистрировались")}</small><strong>{textValue(registrations)}</strong></span>
        <ArrowRight size={18} />
        <span><small>{uiText("3. Оплатили")}</small><strong>{textValue(payments)}</strong></span>
      </div>
    </section>
    <RegistrationsTable registrations={registrationRows} payments={paymentRows} />
    <PaymentsTable payments={paymentRows} />
  </div>;
}

function RegistrationsTable({ registrations, payments }: { registrations: DataRecord[]; payments: DataRecord[] }) {
  useUiLocale();
  return <section className="partner-panel">
    <div className="partner-panel-head">
      <div><h2>{uiText("Регистрации")}</h2><p>{uiText("Пользователи, которые зарегистрировались после перехода по вашим ссылкам.")}</p></div>
      <span className="partner-count-badge"><UserPlus size={14} />{registrations.length}</span>
    </div>
    {registrations.length === 0 ? <EmptyState text={uiText("Регистраций по вашим ссылкам пока нет.")} /> : <div className="partner-data-table-wrap">
      <table className="partner-data-table">
        <thead><tr><th>{uiText("Пользователь")}</th><th>{uiText("Дата регистрации")}</th><th>{uiText("Источник")}</th><th>{uiText("Оплата")}</th></tr></thead>
        <tbody>{registrations.map((registration, index) => {
          const payment = findRegistrationPayment(registration, payments);
          const paymentStatus = payment ? paymentStatusCopy(rowStatus(payment)) : null;
          return <tr key={rowId(registration) ?? index}>
            <td data-label={uiText("Пользователь")}><strong>{customerLabel(registration)}</strong></td>
            <td data-label={uiText("Дата регистрации")}>{registrationDate(registration)}</td>
            <td data-label={uiText("Источник")}>{sourceLabel(registration)}</td>
            <td data-label={uiText("Оплата")}>{paymentStatus
              ? <span className={`partner-status ${paymentStatus.tone}`}>{paymentStatus.label}</span>
              : <span className="partner-payment-unmatched">{uiText("Не зафиксирована")}</span>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
  </section>;
}

function PaymentsTable({ payments }: { payments: DataRecord[] }) {
  useUiLocale();
  return <section className="partner-panel">
    <div className="partner-panel-head">
      <div><h2>{uiText("Оплаты")}</h2><p>{uiText("Оплаты привлечённых пользователей и начисленная по ним комиссия.")}</p></div>
      <span className="partner-count-badge"><CreditCard size={14} />{payments.length}</span>
    </div>
    {payments.length === 0 ? <EmptyState text={uiText("Оплат привлечённых пользователей пока нет.")} /> : <div className="partner-data-table-wrap">
      <table className="partner-data-table">
        <thead><tr><th>{uiText("Пользователь")}</th><th>{uiText("Дата оплаты")}</th><th>{uiText("Сумма")}</th><th>{uiText("Комиссия")}</th><th>{uiText("Статус")}</th></tr></thead>
        <tbody>{payments.map((payment, index) => {
          const status = paymentStatusCopy(rowStatus(payment));
          return <tr key={rowId(payment) ?? index}>
            <td data-label={uiText("Пользователь")}><strong>{customerLabel(payment)}</strong></td>
            <td data-label={uiText("Дата оплаты")}>{paymentDate(payment)}</td>
            <td data-label={uiText("Сумма")}>{formatMoney(payment, "payment")}</td>
            <td data-label={uiText("Комиссия")}>{formatMoney(payment, "commission")}</td>
            <td data-label={uiText("Статус")}><span className={`partner-status ${status.tone}`}>{status.label}</span></td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
  </section>;
}

function FinancesSection({ ledger, payouts, dashboard }: { ledger: DataRecord[]; payouts: DataRecord[]; dashboard: PartnerPortalDashboard | null }) {
  useUiLocale();
  const metrics = dashboard?.metrics ?? {};
  return <div className="partner-section-stack">
    <section className="partner-finance-summary" aria-label={uiText("Сводка по финансам")}>
      <div><span>{uiText("Всего начислено")}</span><strong>{textValue(readValue(metrics, ["earned", "accrued", "ledgerBalance", "ledger_balance"]))}</strong></div>
      <div><span>{uiText("Ожидает выплаты")}</span><strong>{textValue(readValue(metrics, ["pendingPayouts", "pending_payouts", "payoutsPending", "payouts_pending"]))}</strong></div>
      <div><span>{uiText("Выплачено")}</span><strong>{textValue(readValue(metrics, ["paidPayouts", "paid_payouts", "payoutsPaid", "payouts_paid"]))}</strong></div>
    </section>
    <DataSection title={uiText("История начислений")} subtitle={uiText("Комиссии по подтверждённым действиям пользователей Orken.")} rows={ledger} />
    <DataSection title={uiText("История выплат")} subtitle={uiText("Статусы выплат. Реквизиты безопасно хранятся в общей партнёрской системе.")} rows={payouts} />
  </div>;
}

function DataSection({ title, subtitle, rows }: { title: string; subtitle: string; rows: DataRecord[] }) {
  useUiLocale();
  return <section className="partner-panel"><div className="partner-panel-head"><div><h2>{title}</h2><p>{subtitle}</p></div></div><div className="partner-row-list">{rows.length === 0 ? <EmptyState text={uiText("Данных пока нет.")} /> : rows.map((row, index) => {
    const amount = readValue(row, ["amount", "amountText", "amount_text", "amountCents", "amount_cents"]);
    const date = readValue(row, ["createdAt", "created_at", "date"]);
    const status = statusCopy(rowStatus(row));
    return <article className="partner-row" key={rowId(row) ?? index}>
      <div><strong>{rowTitle(row)}</strong><span>{[amount, date].filter(Boolean).map(textValue).join(" · ") || uiText("Подробности появятся после обработки")}</span></div>
      <span className={`partner-status ${status.tone}`}>{status.label}</span>
    </article>;
  })}</div></section>;
}

function ProfileSection({ identity, expiresAt }: { identity: PartnerPortalIdentity | null; expiresAt?: string }) {
  useUiLocale();
  return <section className="partner-panel partner-profile-panel"><div className="partner-panel-head"><div><h2>{uiText("Профиль")}</h2><p>{uiText("Базовые данные из общей партнёрской системы студии.")}</p></div></div><dl><div><dt>{uiText("Имя")}</dt><dd>{identity?.displayName ?? "—"}</dd></div><div><dt>{uiText("Аккаунт")}</dt><dd>{identity?.accountName ?? "—"}</dd></div><div><dt>Email</dt><dd>{identity?.email ?? "—"}</dd></div><div><dt>{uiText("Статус")}</dt><dd>{statusCopy(identity?.status ?? "").label}</dd></div><div><dt>{uiText("Сессия действует до")}</dt><dd>{expiresAt ? new Date(expiresAt).toLocaleString(getFormatLocale()) : "—"}</dd></div></dl></section>;
}

function EmptyState({ text }: { text: string }) {
  useUiLocale();
  return <div className="partner-empty"><ClipboardList size={19} /><span>{text}</span></div>;
}
