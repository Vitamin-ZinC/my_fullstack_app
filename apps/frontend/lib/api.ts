import { CAREER_PREVIEW_KEY } from "@levelup/contracts";
import type {
  AdminGiftDaysResponse,
  AdminCoachPartnershipLead,
  AdminBusinessReport,
  AdminTrafficReport,
  AdminCoachPlatformSnapshot,
  AdminStats,
  AdminUserSummary,
  AudioSuitabilityResponse,
  CoachPartnershipApplicationInput,
  CoachPartnershipApplicationResponse,
  CoachPartnershipLeadStatus,
  CoachPartnershipMaterial,
  CoachCatalogResponse,
  CoachClientDetail,
  CoachConnectionRequestSummary,
  CoachAppointmentSummary,
  CoachScheduleSummary,
  CoachServiceOfferSummary,
  CoachWorkspaceResponse,
  CoachNotificationInbox,
  CoachingTelegramStatus,
  DemoAccessCodeCreated,
  DemoAccessCodeSummary,
  DemoSessionResponse,
  DemoWorkspaceResponse,
  PublicCoachPlatformConfig,
  AppSetting,
  AuthResult,
  AuthSessionResponse,
  CheckoutSessionResponse,
  AnalysisStatusResponse,
  EffectivePromptTemplate,
  FeatureFlag,
  FreeReportResponse,
  FullReportResponse,
  SupportedLocale,
  HabitConfigResponse,
  HabitCoachingHubResponse,
  HabitMeResponse,
  HabitNavigatorResponse,
  HabitNotificationPreferenceSummary,
  HabitProgramResponse,
  HabitProgressResponse,
  IkigaiAnswers,
  MagicLinkRequestResponse,
  MeReportSummary,
  MeResponse,
  PaymentConfigResponse,
  StarterBundleAccess,
  PaymentIntentResponse,
  PhotoSuitabilityResponse,
  PartnerAffiliateProgramInput,
  PartnerAffiliateProgramSummary,
  PartnerCoreAdminSnapshot,
  PartnerCommissionTarget,
  PartnerCommissionTerm,
  PartnerCommissionUpdate,
  PartnerMarketplaceResponse,
  PartnerOfferInput,
  PartnerOfferRedemptionResponse,
  PartnerOfferStatus,
  PartnerOfferSummary,
  PartnerPortalDashboard,
  PartnerPortalLedgerResponse,
  PartnerPortalOffer,
  PartnerPortalPayoutsResponse,
  PartnerPortalReferralLink,
  PartnerPortalSessionResponse,
  PartnerRedemptionSummary,
  PartnerReferralLinkSummary,
  PromoCode,
  ReportContactResponse,
  TelegramLinkTokenResponse,
  TelegramWebLoginResponse,
  TelegramCommunityAdminSnapshot,
  TelegramCommunityChatUpdate,
  TelegramStatusResponse,
  PromptTemplateInput,
  PromptTemplate
} from "@levelup/contracts";
import { getStoredLocale } from "@/lib/locale";
import { trafficRequestHeaders } from "@/lib/webTraffic";
import { translateSystemText } from "@levelup/contracts";
export { getStoredLocale, setStoredLocale } from "@/lib/locale";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const SESSION_ID_KEY = "levelup_session_id";
const GUEST_TOKEN_KEY = "levelup_guest_token";
const REFERRAL_CODE_KEY = "orken_referral_code";
const REPORT_REFERRAL_KEY = "orken_report_entry_referral";

export type TextLocale = "ru" | "en";
export type AnalysisClientMetrics = {
  voiceDurationSeconds?: number;
};
export type HandoffDoc = {
  title: string;
  file: string;
  content: string;
};
export type HandoffDocsResponse = {
  updatedAt: string;
  docs: HandoffDoc[];
};
export type FounderIntakeDecision = "TAKE_NOW" | "CLARIFY_FIRST" | "REVIEW_REQUIRED" | "REJECTED" | "ANSWER_ONLY";
export type FounderIntakeResponse = {
  id: string;
  createdAt: string;
  type: "bug" | "task" | "idea";
  title: string;
  source: string;
  decision: FounderIntakeDecision;
  priority: "NORMAL" | "URGENT";
  summary: string;
  allowedWork: string[];
  risks: string[];
  blockedReasons: string[];
  requiredChecks: string[];
  howToMakeWorkable: string[];
  clarifyingQuestions: string[];
  answer?: string;
  queueStatus: "QUEUED" | "NOT_QUEUED";
  sanitizedBody: string;
};
export type FounderIntakeBatchResponse = {
  createdAt: string;
  message: string;
  queuedCount: number;
  audits: FounderIntakeResponse[];
};
export type FounderIntakeItem = FounderIntakeResponse & {
  codexStatus: string;
  bridgeStatus: string;
  bridgeAttempts: number;
  bridgeLastError?: string | null;
  bridgeDeliveredAt?: string | null;
  bridgeRespondedAt?: string | null;
  codexReply?: string | null;
  updatedAt: string;
};
export type FounderIntakeListResponse = {
  items: FounderIntakeItem[];
};

export class ApiRequestError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "ApiRequestError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...sessionHeaders(),
      ...trafficRequestHeaders(),
      ...(init?.headers ?? {})
    }
  });
  if (!res.ok) {
    const text = await res.text();
    let message = text || `API ${res.status}`;
    let code: string | undefined;
    try {
      const parsed = JSON.parse(text) as { error?: unknown; message?: unknown; code?: unknown };
      if (typeof parsed.code === "string") code = parsed.code;
      if (typeof parsed.error === "string") message = parsed.error;
      else if (typeof parsed.message === "string") message = parsed.message;
    } catch {
      // Keep the original response text when the API did not return JSON.
    }
    throw new ApiRequestError(translateSystemText(message, getStoredLocale()), res.status, code);
  }
  return res.json();
}

function hasWindow() {
  return typeof window !== "undefined";
}

let capturedReferralCode: string | undefined;
let reportEntryCode: string | undefined;
let uncleanedReferralUrl: string | undefined;

function createReferralClickId() {
  const crypto = window.crypto;
  if (typeof crypto?.randomUUID === "function") return crypto.randomUUID();
  if (typeof crypto?.getRandomValues !== "function") return undefined;
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

async function submitReferralClick(code: string, clickId: string) {
  const body = JSON.stringify({ code, clickId });
  const send = async (keepalive: boolean) => fetch(`${API_URL}/api/partners/referral-click`, {
    method: "POST",
    credentials: "omit",
    referrerPolicy: "strict-origin",
    ...(keepalive ? { keepalive: true } : {}),
    headers: { "Content-Type": "application/json" },
    body
  });
  const response = await send(true).catch(() => null);
  if (!response || response.status >= 500) await send(false).catch(() => null);
}

export function captureReferralFromUrl() {
  if (!hasWindow()) return null;
  const url = new URL(window.location.href);
  const raw = url.searchParams.get("ref") ?? url.searchParams.get("referralCode");
  const code = raw?.trim();
  if (!code || code.length > 120 || !/^[A-Za-z0-9._-]+$/.test(code) || !/[A-Za-z0-9]/.test(code)) {
    uncleanedReferralUrl = undefined;
    return null;
  }
  const normalized = code.toUpperCase();
  if (uncleanedReferralUrl === url.href) return normalized;
  capturedReferralCode = normalized;
  try { window.localStorage.setItem(REFERRAL_CODE_KEY, normalized); } catch { /* Click tracking does not require persistent storage. */ }
  reportEntryCode = normalized;
  try { window.sessionStorage.setItem(REPORT_REFERRAL_KEY, normalized); } catch { /* Keep the current-page value. */ }
  const arrivalUrl = url.href;
  url.searchParams.delete("ref");
  url.searchParams.delete("referralCode");
  try {
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    uncleanedReferralUrl = undefined;
  } catch {
    // Some embedded browsers restrict the History API.
    uncleanedReferralUrl = arrivalUrl;
  }
  const clickId = createReferralClickId();
  if (clickId) void submitReferralClick(normalized, clickId);
  return normalized;
}

function readStoredReferralCode() {
  if (!hasWindow()) return undefined;
  const captured = captureReferralFromUrl();
  if (captured) return captured;
  if (capturedReferralCode) return capturedReferralCode;
  try { return window.localStorage.getItem(REFERRAL_CODE_KEY)?.trim() || undefined; } catch { return undefined; }
}

function readCookie(name: string) {
  if (!hasWindow()) return undefined;
  const entry = document.cookie.split("; ").find((item) => item.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : undefined;
}

function partnerPortalWriteHeaders(): Record<string, string> {
  const csrf = readCookie("orken_partner_csrf");
  return csrf ? { "x-partner-csrf": csrf } : {};
}

function storeSession(session: { sessionId: string; guestToken: string }) {
  if (!hasWindow()) return;
  window.sessionStorage.setItem(SESSION_ID_KEY, session.sessionId);
  window.sessionStorage.setItem(GUEST_TOKEN_KEY, session.guestToken);
  window.localStorage.setItem(SESSION_ID_KEY, session.sessionId);
  window.localStorage.setItem(GUEST_TOKEN_KEY, session.guestToken);
}

function clearSession() {
  if (!hasWindow()) return;
  window.sessionStorage.removeItem(SESSION_ID_KEY);
  window.sessionStorage.removeItem(GUEST_TOKEN_KEY);
  window.localStorage.removeItem(SESSION_ID_KEY);
  window.localStorage.removeItem(GUEST_TOKEN_KEY);
}

function sessionHeaders() {
  if (!hasWindow()) return {};
  const sessionId = window.sessionStorage.getItem(SESSION_ID_KEY) ?? window.localStorage.getItem(SESSION_ID_KEY);
  const guestToken = window.sessionStorage.getItem(GUEST_TOKEN_KEY) ?? window.localStorage.getItem(GUEST_TOKEN_KEY);
  return {
    ...(sessionId ? { "x-session-id": sessionId } : {}),
    ...(guestToken ? { "x-guest-token": guestToken } : {}),
    "x-locale": getStoredLocale()
  };
}

export async function ensureGuestSession() {
  if (!hasWindow()) throw new Error("Browser session is required");
  captureReferralFromUrl();
  const existingSessionId = window.sessionStorage.getItem(SESSION_ID_KEY) ?? window.localStorage.getItem(SESSION_ID_KEY);
  const existingGuestToken = window.sessionStorage.getItem(GUEST_TOKEN_KEY) ?? window.localStorage.getItem(GUEST_TOKEN_KEY);
  if (existingSessionId && existingGuestToken) {
    storeSession({ sessionId: existingSessionId, guestToken: existingGuestToken });
    return { sessionId: existingSessionId, guestToken: existingGuestToken };
  }

  const session = await request<{ guestToken: string; sessionId: string }>("/api/auth/guest", {
    method: "POST",
    body: JSON.stringify({ locale: getStoredLocale() })
  });
  storeSession(session);
  return session;
}

function isExpiredSessionError(reason: unknown) {
  return reason instanceof ApiRequestError
    && reason.status === 401
    && (reason.message === "Invalid or expired session" || reason.message === "Session required");
}

async function withFreshGuestSessionRetry<T>(operation: () => Promise<T>) {
  await ensureGuestSession();
  try {
    return await operation();
  } catch (reason) {
    if (!isExpiredSessionError(reason)) throw reason;
    clearSession();
    await ensureGuestSession();
    return operation();
  }
}

export const contentSettingKey = (locale: string) => `site_texts_${locale}`;
export const reportPriceAmountSettingKey = "report_price_amount";
export const reportPriceCurrencySettingKey = "report_price_currency";
export const habitPriceAmountSettingKey = "habit_subscription_price_amount";
export const habitPriceCurrencySettingKey = "habit_subscription_price_currency";
export const habitTrialDaysSettingKey = "habit_trial_days";
export const enabledLocalesSettingKey = "enabled_locales";
export const defaultLocaleSettingKey = "default_locale";
export const habitWeekSummaryModeSettingKey = "habit_week_summary_mode";
export const habitWeekSummaryModelSettingKey = "habit_week_summary_model";
export const habitNavigatorTemperatureSettingKey = "habit_navigator_temperature";
export const telegramRateLimitWindowMsSettingKey = "telegram_rate_limit_window_ms";
export const telegramRateLimitMaxSettingKey = "telegram_rate_limit_max";
export const telegramReminderTemplateSettingKey = "telegram_reminder_template";
export const telegramWebLoginEnabledSettingKey = "telegram_web_login_enabled";
export const telegramWelcomeTemplateSettingKey = "telegram_welcome_template";
export const telegramTodayTemplateSettingKey = "telegram_today_template";
export const telegramCommunityMorningTemplateSettingKey = "telegram_community_morning_template";
export const telegramCommunityMiddayTemplateSettingKey = "telegram_community_midday_template";
export const telegramCommunityEveningTemplateSettingKey = "telegram_community_evening_template";
export const telegramCommunityWelcomeTemplateSettingKey = "telegram_community_welcome_template";
export const telegramCommunityTemperatureSettingKey = "telegram_community_temperature";
export const habitAssistantAvatarUrlSettingKey = "habit_assistant_avatar_url";

export const contentApi = {
  get: (locale: TextLocale) => request<{ locale: TextLocale; value: unknown | null }>(`/api/content/${locale}`)
};

export const api = {
  createGuest: () => ensureGuestSession(),
  getSession: () => request<AuthSessionResponse>("/api/auth/session"),
  register: async (email: string, password: string, name?: string) => {
    await ensureGuestSession();
    const result = await request<AuthResult>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, name: name?.trim() || undefined, referralCode: readStoredReferralCode() })
    });
    storeSession(result);
    return result;
  },
  login: async (email: string, password: string) => {
    await ensureGuestSession();
    const result = await request<AuthResult>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password })
    });
    storeSession(result);
    return result;
  },
  requestMagicLink: async (email: string, next?: string) => {
    await ensureGuestSession();
    return request<MagicLinkRequestResponse>("/api/auth/magic-link/request", {
      method: "POST",
      body: JSON.stringify({ email, ...(next ? { next } : {}) })
    });
  },
  requestPasswordReset: (email: string) => request<{ ok: true }>("/api/auth/password/reset/request", { method: "POST", body: JSON.stringify({ email }) }),
  confirmPasswordReset: async (token: string, password: string) => {
    const result = await request<{ ok: true }>("/api/auth/password/reset/confirm", { method: "POST", body: JSON.stringify({ token, password }) });
    clearSession();
    return result;
  },
  requestEmailVerification: () => request<{ ok: true }>("/api/auth/email/verification/request", { method: "POST", body: "{}" }),
  confirmEmailVerification: (token: string) => request<{ ok: true }>("/api/auth/email/verification/confirm", { method: "POST", body: JSON.stringify({ token }) }),
  verifyMagicLink: async (token: string) => {
    await ensureGuestSession();
    const result = await request<AuthResult>("/api/auth/magic-link/verify", {
      method: "POST",
      body: JSON.stringify({ token, referralCode: readStoredReferralCode() })
    });
    storeSession(result);
    return result;
  },
  logout: async () => {
    await request<{ ok: true }>("/api/auth/logout", { method: "POST" }).catch(() => ({ ok: true as const }));
    clearSession();
  },
  me: () => request<MeResponse>("/api/me"),
  myReports: () => request<MeReportSummary[]>("/api/me/reports"),
  habitsMe: async () => {
    await ensureGuestSession();
    return request<HabitMeResponse>("/api/habits/me");
  },
  habitProgress: async (period: "days" | "weeks" | "month" = "days") => {
    await ensureGuestSession();
    return request<HabitProgressResponse>(`/api/habits/progress?period=${encodeURIComponent(period)}`);
  },
  habitCoaching: async () => {
    await ensureGuestSession();
    return request<HabitCoachingHubResponse>("/api/habits/coaching");
  },
  coachingNotifications: () => request<CoachNotificationInbox>("/api/habits/coaching/notifications"),
  readCoachingNotifications: (input: { id: string } | { all: true }) => request<{ ok: true }>("/api/habits/coaching/notifications/read", { method: "POST", body: JSON.stringify(input) }),
  coachingTelegram: () => request<CoachingTelegramStatus>("/api/habits/coaching/telegram"),
  coachingTelegramLink: () => request<TelegramLinkTokenResponse>("/api/telegram/link-token", { method: "POST", body: JSON.stringify({ coachingOnly: true }) }),
  setCoachingTelegram: (enabled: boolean) => request<{ ok: true }>("/api/habits/coaching/telegram", { method: "PATCH", body: JSON.stringify({ enabled }) }),
  acceptCoachInvite: async (token: string, journalConsent = false) => {
    await ensureGuestSession();
    return request<{ relationshipId: string; status: string }>("/api/habits/coaching/invitations/accept", { method: "POST", body: JSON.stringify({ token, metricsConsent: true, journalConsent }) });
  },
  updateCoachConsent: (relationshipId: string, metricsConsent: boolean, journalConsent: boolean) => request<{ relationshipId: string; metricsConsent: boolean; journalConsent: boolean }>(`/api/habits/coaching/${encodeURIComponent(relationshipId)}/consent`, { method: "PATCH", body: JSON.stringify({ metricsConsent, journalConsent }) }),
  sendCoachMessage: (relationshipId: string, text: string) => request<{ message: unknown }>(`/api/habits/coaching/${encodeURIComponent(relationshipId)}/messages`, { method: "POST", body: JSON.stringify({ text }) }),
  completeCoachAssignment: (id: string) => request<{ ok: true }>(`/api/habits/coaching/assignments/${encodeURIComponent(id)}/complete`, { method: "POST", body: JSON.stringify({}) }),
  decideCoachHabit: (id: string, decision: "accept" | "decline") => request<{ ok: true; status: string; enrollmentId?: string }>(`/api/habits/coaching/habits/${encodeURIComponent(id)}/decision`, { method: "POST", body: JSON.stringify({ decision }) }),
  coachBooking: (orderId: string) => request<{ provider: "ORKEN" | "GOOGLE" | "CALENDLY"; timezone: string; slots: Array<{ startsAt: string; endsAt: string }>; externalUrl?: string | null; bookingDeadline?: string | null }>(`/api/habits/coaching/orders/${encodeURIComponent(orderId)}/booking`),
  bookCoachOrder: (orderId: string, startsAt: string) => request<{ appointment: CoachAppointmentSummary }>(`/api/habits/coaching/orders/${encodeURIComponent(orderId)}/book`, { method: "POST", body: JSON.stringify({ startsAt }) }),
  redeemCoachReward: (rewardId: string, relationshipId: string, idempotencyKey: string) => request<{ redemption: unknown }>(`/api/habits/coaching/rewards/${encodeURIComponent(rewardId)}/redeem`, { method: "POST", body: JSON.stringify({ relationshipId, idempotencyKey }) }),
  searchHabitArchive: async (query: { q?: string; from?: string; to?: string; minEnergy?: number; type?: "all" | "insights" | "metrics"; author?: "all" | "user" | "coach" | "system" }) => {
    await ensureGuestSession();
    const params = new URLSearchParams();
    Object.entries(query).forEach(([key, value]) => { if (value !== undefined && value !== "") params.set(key, String(value)); });
    return request<{ insights: Array<{ id: string; text: string; source: string; habitTitle?: string | null; createdAt: string }>; metrics: Array<{ date: string; energy: number; clarity: number; stability: number; wellness: number }> }>(`/api/habits/archive/search?${params.toString()}`);
  },
  habitConfig: () => request<HabitConfigResponse>("/api/habits/config"),
  activateHabitsFromReport: async (analysisId: string) => {
    await ensureGuestSession();
    return request<HabitProgramResponse>(`/api/habits/enroll-from-report/${encodeURIComponent(analysisId)}`, {
      method: "POST",
      body: JSON.stringify({})
    });
  },
  startHabitProgram: async (focus?: "energy" | "focus" | "career" | "rhythm") => {
    await ensureGuestSession();
    return request<HabitProgramResponse>("/api/habits/start", {
      method: "POST",
      body: JSON.stringify({ focus })
    });
  },
  startHabitProgramWithProfile: async (payload: {
    focus?: "energy" | "focus" | "career" | "rhythm";
    name?: string;
    weakZone?: string;
    reminderTime?: string;
  }) => {
    await ensureGuestSession();
    return request<HabitProgramResponse>("/api/habits/start", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  },
  saveHabitMetric: (payload: { programId: string; date?: string; energy: number; clarity: number; stability: number }) => request<HabitProgramResponse>("/api/habits/metrics", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  saveHabitCheckin: (payload: {
    programId: string;
    enrollmentId: string;
    date?: string;
    completed?: boolean;
    note?: string;
    energy?: number;
    clarity?: number;
    stability?: number;
  }) => request<HabitProgramResponse>("/api/habits/checkins", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  saveHabitInsight: (payload: { programId: string; enrollmentId?: string; text: string; source?: string }) => request<HabitProgramResponse>("/api/habits/insights", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  updateHabitDailyTaskVariant: (payload: { programId: string; taskId: string; mode: "SOFTEN" | "REPLACE" }) => request<HabitProgramResponse>("/api/habits/daily-task-variant", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  createHabitCalendarEvent: (payload: {
    programId: string;
    enrollmentId?: string;
    dailyTaskId?: string;
    startsAt?: string;
    durationMinutes?: number;
  }) => request<HabitProgramResponse>("/api/habits/calendar-events", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  updateHabitSettings: (payload: {
    programId: string;
    name?: string;
    weakZone?: string;
    reminderEnabled?: boolean;
    reminderTime?: string;
    avatar?: string;
  }) => request<HabitProgramResponse>("/api/habits/settings", {
    method: "PATCH",
    body: JSON.stringify(payload)
  }),
  uploadHabitAvatar: async (file: Blob) => {
    await ensureGuestSession();
    const res = await fetch(`${API_URL}/api/habits/avatar`, {
      method: "POST",
      credentials: "include",
      headers: {
        ...sessionHeaders(),
        "Content-Type": file.type || "application/octet-stream"
      },
      body: file
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json() as Promise<{ ok: true; url: string }>;
  },
  startHabitSubscriptionCheckout: (programId: string) => request<{ url?: string; sessionId?: string } | HabitProgramResponse>("/api/habits/subscription/checkout", {
    method: "POST",
    body: JSON.stringify({ programId })
  }),
  pauseHabitSubscription: (programId: string) => request<HabitProgramResponse>("/api/habits/subscription/pause", {
    method: "POST",
    body: JSON.stringify({ programId })
  }),
  cancelHabitSubscription: (programId: string) => request<HabitProgramResponse>("/api/habits/subscription/cancel", {
    method: "POST",
    body: JSON.stringify({ programId })
  }),
  advanceHabitWeek: (payload: { programId: string; force?: boolean }) => request<HabitProgramResponse>("/api/habits/advance", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  freezeHabitWeek: (programId: string) => request<HabitProgramResponse>("/api/habits/freeze", {
    method: "POST",
    body: JSON.stringify({ programId })
  }),
  askHabitNavigator: (payload: {
    programId?: string;
    threadId?: string;
    message: string;
    messages?: Array<{ role: "user" | "assistant"; text: string }>;
    context?: Record<string, unknown>;
  }) => request<HabitNavigatorResponse>("/api/habits/navigator", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  partnerMarketplace: async () => {
    await ensureGuestSession();
    return request<PartnerMarketplaceResponse>("/api/partners/marketplace");
  },
  redeemPartnerOffer: async (offerId: string, idempotencyKey?: string) => {
    await ensureGuestSession();
    return request<PartnerOfferRedemptionResponse>(`/api/partners/offers/${encodeURIComponent(offerId)}/redeem`, {
      method: "POST",
      body: JSON.stringify({ idempotencyKey })
    });
  },
  handoffDocs: (password: string) => request<HandoffDocsResponse>("/api/docs/handoff", {
    method: "POST",
    body: JSON.stringify({ password })
  }),
  submitFounderIntake: (payload: {
    password: string;
    type: "bug" | "task" | "idea";
    title: string;
    body: string;
    expected?: string;
    actual?: string;
    steps?: string;
    priority?: "NORMAL" | "URGENT";
    source?: string;
  }) => request<FounderIntakeBatchResponse>("/api/docs/intake", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  sendFounderChat: (payload: {
    password: string;
    message: string;
    type?: "bug" | "task" | "idea";
    priority?: "NORMAL" | "URGENT";
  }) => request<FounderIntakeBatchResponse>("/api/docs/intake", {
    method: "POST",
    body: JSON.stringify({
      password: payload.password,
      type: payload.type ?? "bug",
      title: payload.message.slice(0, 120),
      body: payload.message,
      priority: payload.priority,
      source: "founder-docs-chat"
    })
  }),
  listFounderIntake: (payload: {
    password: string;
    limit?: number;
    decision?: string;
    codexStatus?: string;
    queueStatus?: string;
  }) => request<FounderIntakeListResponse>("/api/docs/intake/list", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  updateFounderIntakeStatus: (payload: {
    password: string;
    id: string;
    codexStatus: "ACKNOWLEDGED" | "ANALYZED" | "QUEUED" | "IN_PROGRESS" | "DONE" | "BLOCKED" | "IGNORED" | "WAITING_CLARIFICATION";
    priority?: "NORMAL" | "URGENT";
    reply?: string;
    notes?: string;
  }) => request<{ ok: true; item: FounderIntakeItem }>("/api/docs/intake/status", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  telegramStatus: async (programId?: string) => {
    await ensureGuestSession();
    const query = programId ? `?programId=${encodeURIComponent(programId)}` : "";
    return request<TelegramStatusResponse>(`/api/telegram/status${query}`);
  },
  createTelegramLinkToken: async (programId?: string) => {
    await ensureGuestSession();
    return request<TelegramLinkTokenResponse>("/api/telegram/link-token", {
      method: "POST",
      body: JSON.stringify({ programId })
    });
  },
  updateTelegramPreferences: async (payload: {
    programId: string;
    telegramEnabled?: boolean;
    reminderTime?: string;
    timezone?: string;
    quietHoursStart?: string | null;
    quietHoursEnd?: string | null;
    motivationFrequency?: "off" | "daily" | "weekdays" | "weekly";
  }) => {
    await ensureGuestSession();
    return request<{ preferences: HabitNotificationPreferenceSummary }>("/api/telegram/preferences", {
      method: "PATCH",
      body: JSON.stringify(payload)
    });
  },
  verifyTelegramWebLogin: async (token: string) => {
    const result = await request<TelegramWebLoginResponse>("/api/telegram/web-login/verify", {
      method: "POST",
      body: JSON.stringify({ token })
    });
    storeSession(result);
    return result;
  },
  createAnalysis: async (audioMimeType = "audio/webm") => {
    captureReferralFromUrl();
    let previewSession: string | null = null;
    let reportPreview: "alma-job" | undefined;
    let pilotReferralCode = reportEntryCode;
    try {
      const preview = sessionStorage.getItem(CAREER_PREVIEW_KEY);
      if (preview === "1" || preview === "alma-job") previewSession = sessionStorage.getItem("levelup_admin_session");
      if (preview === "alma-job" && previewSession) reportPreview = preview;
      pilotReferralCode ??= sessionStorage.getItem(REPORT_REFERRAL_KEY) ?? undefined;
    } catch { /* Browser storage is not required for normal diagnostics. */ }
    const result = await withFreshGuestSessionRetry(() => request<{
      analysisId: string;
      audioUploadUrl: string;
      photoUploadUrl: string;
    }>("/api/analyses", {
      method: "POST",
      ...(previewSession ? { headers: { "x-admin-session": previewSession } } : {}),
      body: JSON.stringify({ locale: getStoredLocale(), audioConsent: true, audioMimeType, pilotReferralCode, reportPreview })
    }));
    reportEntryCode = undefined;
    try {
      sessionStorage.removeItem(CAREER_PREVIEW_KEY);
      sessionStorage.removeItem(REPORT_REFERRAL_KEY);
    } catch { /* Nothing to clear. */ }
    return result;
  },
  confirmAnalysis: (analysisId: string, ikigaiAnswers: IkigaiAnswers, clientMetrics?: AnalysisClientMetrics) => request<{ status: string; jobId: string }>(`/api/analyses/${analysisId}/confirm`, {
    method: "POST",
    body: JSON.stringify({ ikigaiAnswers, ...(clientMetrics ? { clientMetrics } : {}) })
  }),
  validateAnalysisPhoto: (analysisId: string) => request<PhotoSuitabilityResponse>(`/api/analyses/${analysisId}/photo/validate`, {
    method: "POST",
    body: JSON.stringify({ consent: true })
  }),
  validateAnalysisAudio: (analysisId: string) => request<AudioSuitabilityResponse>(`/api/analyses/${analysisId}/audio/validate`, {
    method: "POST",
    body: JSON.stringify({ consent: true })
  }),
  getStatus: (analysisId: string) => request<AnalysisStatusResponse>(`/api/analyses/${analysisId}/status`),
  getFreeReport: (analysisId: string) => request<FreeReportResponse>(`/api/analyses/${analysisId}/report/free`),
  getFullReport: (analysisId: string) => request<FullReportResponse>(`/api/analyses/${analysisId}/report/full`),
  retryFullReport: (analysisId: string) => request<{ status: "PENDING" | "DONE" }>(`/api/analyses/${analysisId}/report/full/retry`, { method: "POST", body: "{}" }),
  translateFreeReport: (analysisId: string, language: SupportedLocale, signal: AbortSignal) =>
    request<FreeReportResponse>(`/api/analyses/${analysisId}/report/free/translation`, {
      method: "POST", body: JSON.stringify({ language }), signal
    }),
  translateFullReport: (analysisId: string, language: SupportedLocale, signal: AbortSignal) =>
    request<FullReportResponse>(`/api/analyses/${analysisId}/report/full/translation`, {
      method: "POST", body: JSON.stringify({ language }), signal
    }),
  saveReportContact: (analysisId: string, email: string) => request<ReportContactResponse>(`/api/analyses/${analysisId}/contact`, {
    method: "POST",
    body: JSON.stringify({ email, referralCode: readStoredReferralCode() })
  }),
  getPaymentConfig: () => request<PaymentConfigResponse>("/api/payments/config"),
  getPaymentOrder: (analysisId: string) => request<{ order: { productCode: string; currency: string; priceLabel: string; bundleName: string | null; navigatorMonths: number; repeatDiagnostics: number } | null }>(`/api/payments/order/${encodeURIComponent(analysisId)}`),
  getBundleAccess: () => request<StarterBundleAccess>("/api/payments/bundle-access"),
  claimBundleReport: (analysisId: string) => request<{ url: string }>("/api/payments/claim-bundle-report", {
    method: "POST", body: JSON.stringify({ analysisId })
  }),
  createPaymentIntent: (analysisId: string, promoCode?: string) => request<PaymentIntentResponse>("/api/payments/create-intent", {
    method: "POST",
    body: JSON.stringify({ analysisId, promoCode: promoCode?.trim() || undefined })
  }),
  createCheckoutSession: (analysisId: string, promoCode?: string, productCode: "REPORT" | "STARTER" = "REPORT", currency?: "eur" | "rub") => request<CheckoutSessionResponse>("/api/payments/create-checkout-session", {
    method: "POST",
    body: JSON.stringify({ analysisId, promoCode: promoCode?.trim() || undefined, productCode, currency })
  }),
  trackEvent: async (name: string, properties?: Record<string, unknown>, analysisId?: string) => {
    await ensureGuestSession();
    return request<{ ok: true }>("/api/events", {
      method: "POST",
      body: JSON.stringify({ name, properties, analysisId, locale: getStoredLocale() })
    });
  },
  getContent: contentApi.get
};

export const partnerPortalApi = {
  register: (payload: {
    email: string;
    password: string;
    displayName: string;
    accountName: string;
    accountType: "organization" | "individual";
    idempotencyKey: string;
  }) => request<PartnerPortalSessionResponse>("/api/partners/portal/register", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  login: (payload: { email: string; password: string }) => request<PartnerPortalSessionResponse>("/api/partners/portal/login", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  logout: () => request<{ ok: true }>("/api/partners/portal/logout", {
    method: "POST",
    headers: partnerPortalWriteHeaders(),
    body: JSON.stringify({})
  }),
  me: () => request<PartnerPortalSessionResponse>("/api/partners/portal/me"),
  dashboard: () => request<PartnerPortalDashboard>("/api/partners/portal/dashboard"),
  referralLinks: () => request<{ links: PartnerPortalReferralLink[] }>("/api/partners/portal/referral-links"),
  createReferralLink: (payload: { channel: string; idempotencyKey: string }) => request<{ link: PartnerPortalReferralLink }>("/api/partners/portal/referral-links", {
    method: "POST",
    headers: partnerPortalWriteHeaders(),
    body: JSON.stringify(payload)
  }),
  offers: () => request<{ offers: PartnerPortalOffer[] }>("/api/partners/portal/offers"),
  createOffer: (payload: {
    offer: string;
    kind: "paid_service" | "qualified_lead" | "portfolio_credit" | "reward_trial" | "manual_deal";
    surface: "rewards_tab" | "milestone_modal" | "home_module" | "admin_recommendation";
    price: string;
    cap: string;
    partnerPayoutCents: number;
    idempotencyKey: string;
  }) => request<{ offer: PartnerPortalOffer }>("/api/partners/portal/offers", {
    method: "POST",
    headers: partnerPortalWriteHeaders(),
    body: JSON.stringify(payload)
  }),
  updateOffer: (offerId: string, payload: {
    offer?: string;
    kind?: "paid_service" | "qualified_lead" | "portfolio_credit" | "reward_trial" | "manual_deal";
    surface?: "rewards_tab" | "milestone_modal" | "home_module" | "admin_recommendation";
    price?: string;
    cap?: string;
    partnerPayoutCents?: number;
    idempotencyKey: string;
  }) => request<{ offer: PartnerPortalOffer }>(`/api/partners/portal/offers/${encodeURIComponent(offerId)}`, {
    method: "PATCH",
    headers: partnerPortalWriteHeaders(),
    body: JSON.stringify(payload)
  }),
  submitOfferReview: (offerId: string, idempotencyKey: string) => request<{ offer: PartnerPortalOffer }>(`/api/partners/portal/offers/${encodeURIComponent(offerId)}/submit-review`, {
    method: "POST",
    headers: partnerPortalWriteHeaders(),
    body: JSON.stringify({ idempotencyKey })
  }),
  ledger: () => request<{ ledger: PartnerPortalLedgerResponse }>("/api/partners/portal/ledger"),
  payouts: () => request<{ payouts: PartnerPortalPayoutsResponse }>("/api/partners/portal/payouts")
};

export const coachPartnershipApi = {
  apply: (payload: CoachPartnershipApplicationInput) => request<CoachPartnershipApplicationResponse>("/api/coaches/applications", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  material: (token: string) => request<CoachPartnershipMaterial>(`/api/coaches/material/${encodeURIComponent(token)}`)
};

export const coachCatalogApi = {
  requestConnection: async (coachId: string, message: string) => {
    await ensureGuestSession();
    return request<{ request: CoachConnectionRequestSummary }>(`/api/coaches/${encodeURIComponent(coachId)}/connection-requests`, { method: "POST", body: JSON.stringify({ message }) });
  },
  cancelConnectionRequest: (id: string) => request<{ request: CoachConnectionRequestSummary }>(`/api/habits/coaching/connection-requests/${encodeURIComponent(id)}/cancel`, { method: "POST", body: JSON.stringify({}) }),
  config: () => request<PublicCoachPlatformConfig>("/api/coaches/config"),
  list: (query?: { city?: string; specialization?: string; language?: string; accepting?: boolean }) => {
    const params = new URLSearchParams();
    Object.entries(query ?? {}).forEach(([key, value]) => { if (value !== undefined && value !== "") params.set(key, String(value)); });
    return request<CoachCatalogResponse>(`/api/coaches${params.size ? `?${params.toString()}` : ""}`);
  },
  get: (slug: string) => request<{ coach: CoachCatalogResponse["coaches"][number] & { rewards?: unknown[]; site?: unknown }; servicesCommerceEnabled: boolean }>(`/api/coaches/${encodeURIComponent(slug)}`),
  checkout: async (offerId: string, idempotencyKey: string) => {
    await ensureGuestSession();
    return request<{ url?: string; order: unknown }>(`/api/coaches/services/${encodeURIComponent(offerId)}/checkout`, { method: "POST", body: JSON.stringify({ idempotencyKey }) });
  }
};

export const coachApi = {
  telegram: () => request<CoachingTelegramStatus>("/api/coach/telegram"),
  telegramLink: () => request<TelegramLinkTokenResponse>("/api/coach/telegram/link-token", { method: "POST", headers: partnerPortalWriteHeaders(), body: "{}" }),
  setTelegram: (enabled: boolean) => request<{ ok: true }>("/api/coach/telegram", { method: "PATCH", headers: partnerPortalWriteHeaders(), body: JSON.stringify({ enabled }) }),
  disconnectTelegram: () => request<{ ok: true }>("/api/coach/telegram", { method: "DELETE", headers: partnerPortalWriteHeaders() }),
  notifications: () => request<CoachNotificationInbox>("/api/coach/notifications"),
  readNotifications: (input: { id: string } | { all: true }) => request<{ ok: true }>("/api/coach/notifications/read", { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify(input) }),
  decideConnectionRequest: (id: string, payload: { decision: "accept" | "decline"; funding: "COACH_PAID" | "SELF_FUNDED"; note?: string }) => request<{ request: CoachConnectionRequestSummary }>(`/api/coach/connection-requests/${encodeURIComponent(id)}/decision`, { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify(payload) }),
  workspace: () => request<CoachWorkspaceResponse>("/api/coach/workspace"),
  captureAttribution: (referralCode: string) => request<{ captured: boolean }>("/api/coach/attribution", { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify({ referralCode }) }),
  profile: (payload: { displayName: string; slug: string; headline?: string | null; bio?: string | null; city?: string | null; specializations: string[]; languages: string[]; avatarUrl?: string | null; coverImageUrl?: string | null; acceptingOrders: boolean }) => request<{ profile: unknown }>("/api/coach/profile", { method: "PATCH", headers: partnerPortalWriteHeaders(), body: JSON.stringify(payload) }),
  uploadAvatar: async (file: Blob) => {
    const res = await fetch(`${API_URL}/api/coach/profile/avatar`, { method: "POST", credentials: "include", headers: { ...partnerPortalWriteHeaders(), "Content-Type": file.type || "application/octet-stream" }, body: file });
    if (!res.ok) throw new Error(await res.text());
    return res.json() as Promise<{ avatarUrl: string; profile: unknown }>;
  },
  client: (relationshipId: string, options?: { journal?: boolean; signal?: AbortSignal }) => request<CoachClientDetail>(
    `/api/coach/clients/${encodeURIComponent(relationshipId)}?journal=${options?.journal ? "1" : "0"}`, { cache: "no-store", signal: options?.signal }
  ),
  journalAccess: (relationshipId: string, last: boolean | null, signal: AbortSignal) => request<{ allowed: boolean }>(
    `/api/coach/clients/${encodeURIComponent(relationshipId)}/journal-access${last === null ? "" : `?after=${last ? "1" : "0"}`}`,
    { cache: "no-store", signal }
  ),
  invite: (payload: { email?: string; funding: "COACH_PAID" | "CLIENT_PAID" }) => request<{ inviteId: string; connectUrl: string; expiresAt: string }>("/api/coach/invites", { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify(payload) }),
  message: (relationshipId: string, text: string) => request<{ message: unknown }>(`/api/coach/clients/${encodeURIComponent(relationshipId)}/messages`, { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify({ text }) }),
  assignment: (relationshipId: string, payload: { title: string; details: string; dueAt?: string | null }) => request<{ assignment: unknown }>(`/api/coach/clients/${encodeURIComponent(relationshipId)}/assignments`, { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify(payload) }),
  habit: (relationshipId: string, payload: { habitDefinitionId?: string | null; title: string; focus: string; practice: string; why: string; startsAt?: string; endsAt?: string | null }) => request<{ assignment: unknown }>(`/api/coach/clients/${encodeURIComponent(relationshipId)}/habits`, { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify(payload) }),
  saveOffer: (payload: Partial<CoachServiceOfferSummary> & Pick<CoachServiceOfferSummary, "type" | "paymentModel" | "title" | "description" | "amount" | "currency">) => request<{ offer: CoachServiceOfferSummary }>("/api/coach/services", { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify(payload) }),
  submitOffer: (id: string) => request<{ offer: CoachServiceOfferSummary }>(`/api/coach/services/${encodeURIComponent(id)}/submit-review`, { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify({}) }),
  checkoutPlan: (id: string, idempotencyKey: string) => request<{ url?: string }>(`/api/coach/subscription/checkout/${encodeURIComponent(id)}`, { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify({ idempotencyKey }) }),
  changePlan: (id: string, idempotencyKey: string) => request<{ changed: boolean; nextChargeAt?: string | null }>(`/api/coach/subscription/change/${encodeURIComponent(id)}`, { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify({ idempotencyKey }) }),
  subscriptionPortal: () => request<{ url: string }>("/api/coach/subscription/portal", { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify({}) }),
  checkoutSite: (id: string, slug: string) => request<{ url?: string }>(`/api/coach/sites/checkout/${encodeURIComponent(id)}`, { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify({ slug }) }),
  updateSite: (id: string, payload: { content?: Record<string, unknown>; theme?: Record<string, unknown>; customDomain?: string | null }) => request<{ site: unknown; verification?: { record: string; type: string; value: string } | null }>(`/api/coach/sites/${encodeURIComponent(id)}`, { method: "PATCH", headers: partnerPortalWriteHeaders(), body: JSON.stringify(payload) }),
  verifySiteDomain: (id: string) => request<{ site: unknown }>(`/api/coach/sites/${encodeURIComponent(id)}/verify-domain`, { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify({}) }),
  createReward: (payload: { title: string; description: string; pointsCost: number; entitlementType: string; entitlementValue?: string | null }) => request<{ reward: unknown }>("/api/coach/rewards", { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify(payload) }),
  scheduling: () => request<{ schedule: CoachScheduleSummary; appointments: CoachAppointmentSummary[] }>("/api/coach/scheduling"),
  updateScheduling: (payload: Omit<CoachScheduleSummary, "availabilityRules" | "availabilityExceptions" | "integrations">) => request<{ schedule: CoachScheduleSummary }>("/api/coach/scheduling/settings", { method: "PUT", headers: partnerPortalWriteHeaders(), body: JSON.stringify(payload) }),
  updateAvailability: (rules: CoachScheduleSummary["availabilityRules"]) => request<{ schedule: CoachScheduleSummary }>("/api/coach/scheduling/availability", { method: "PUT", headers: partnerPortalWriteHeaders(), body: JSON.stringify({ rules }) }),
  addScheduleException: (payload: { date: string; isAvailable: boolean; startMinute?: number | null; endMinute?: number | null; note?: string | null }) => request<{ exception: unknown }>("/api/coach/scheduling/exceptions", { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify(payload) }),
  deleteScheduleException: (id: string) => request<{ ok: boolean }>(`/api/coach/scheduling/exceptions/${encodeURIComponent(id)}`, { method: "DELETE", headers: partnerPortalWriteHeaders() }),
  updateAppointment: (id: string, status: "COMPLETED" | "NO_SHOW" | "CANCELLED") => request<{ appointment: CoachAppointmentSummary }>(`/api/coach/scheduling/appointments/${encodeURIComponent(id)}`, { method: "PATCH", headers: partnerPortalWriteHeaders(), body: JSON.stringify({ status }) }),
  connectGoogleCalendar: () => request<{ url: string }>("/api/coach/google-calendar/connect", { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify({}) }),
  disconnectGoogleCalendar: () => request<{ ok: boolean }>("/api/coach/google-calendar", { method: "DELETE", headers: partnerPortalWriteHeaders() }),
  connectCalendly: () => request<{ url: string }>("/api/coach/calendly/connect", { method: "POST", headers: partnerPortalWriteHeaders(), body: JSON.stringify({}) }),
  calendlyEventTypes: () => request<{ eventTypes: Array<{ uri: string; name: string; duration: number; schedulingUrl: string; active: boolean }> }>("/api/coach/calendly/event-types")
};

export async function uploadMedia(uploadUrl: string, blob: Blob) {
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": blob.type || "application/octet-stream" },
    body: blob
  });
  if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
}

export function createProgressSource(analysisId: string) {
  const params = new URLSearchParams(sessionHeaders() as Record<string, string>);
  return new EventSource(`${API_URL}/api/analyses/${analysisId}/stream?${params.toString()}`);
}

export function storeAnalysisDraft(draft: { analysisId: string; audioUploadUrl: string; photoUploadUrl: string }) {
  if (!hasWindow()) return;
  window.sessionStorage.setItem("levelup_analysis_id", draft.analysisId);
  window.sessionStorage.setItem("levelup_audio_upload_url", draft.audioUploadUrl);
  window.sessionStorage.setItem("levelup_photo_upload_url", draft.photoUploadUrl);
}

export function getAnalysisDraft() {
  if (!hasWindow()) return null;
  const analysisId = window.sessionStorage.getItem("levelup_analysis_id");
  const audioUploadUrl = window.sessionStorage.getItem("levelup_audio_upload_url");
  const photoUploadUrl = window.sessionStorage.getItem("levelup_photo_upload_url");
  if (!analysisId || !audioUploadUrl || !photoUploadUrl) return null;
  return { analysisId, audioUploadUrl, photoUploadUrl };
}

export function restoreSessionFromUrl() {
  if (!hasWindow()) return false;
  const url = new URL(window.location.href);
  const sessionId = url.searchParams.get("x-session-id");
  const guestToken = url.searchParams.get("x-guest-token");
  if (!sessionId || !guestToken) return false;

  window.sessionStorage.setItem(SESSION_ID_KEY, sessionId);
  window.sessionStorage.setItem(GUEST_TOKEN_KEY, guestToken);
  window.localStorage.setItem(SESSION_ID_KEY, sessionId);
  window.localStorage.setItem(GUEST_TOKEN_KEY, guestToken);
  url.searchParams.delete("x-session-id");
  url.searchParams.delete("x-guest-token");
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  return true;
}

export const demoApi = {
  access: (code: string) => request<DemoSessionResponse>("/api/demo/access", {
    method: "POST",
    body: JSON.stringify({ code })
  }),
  session: () => request<DemoSessionResponse>("/api/demo/session"),
  workspace: () => request<DemoWorkspaceResponse>("/api/demo/workspace"),
  logout: () => request<{ ok: true }>("/api/demo/logout", { method: "POST" })
};

async function adminRequest<T>(path: string, init?: RequestInit): Promise<T> {
  if (!hasWindow()) throw new Error("Admin API is only available in the browser");
  const token = window.sessionStorage.getItem("levelup_admin_token") ?? "";
  const adminSession = window.sessionStorage.getItem("levelup_admin_session") ?? "";
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "x-admin-token": token } : {}),
      ...(adminSession ? { "x-admin-session": adminSession } : {}),
      ...(init?.headers ?? {})
    }
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export const adminApi = {
  login: (password: string) => adminRequest<{ adminSession: string; expiresInSeconds: number }>("/api/admin/login", {
    method: "POST",
    body: JSON.stringify({ password })
  }),
  stats: () => adminRequest<AdminStats>("/api/admin/stats"),
  businessReport: (days = 30) => adminRequest<AdminBusinessReport>(`/api/admin/reports/business?days=${encodeURIComponent(String(days))}`),
  trafficReport: (days = 30) => adminRequest<AdminTrafficReport>(`/api/admin/reports/traffic?days=${encodeURIComponent(String(days))}`),
  analyses: () => adminRequest<unknown[]>("/api/admin/analyses"),
  users: (query?: { q?: string; limit?: number; offset?: number }) => {
    const params = new URLSearchParams();
    if (query?.q?.trim()) params.set("q", query.q.trim());
    if (query?.limit) params.set("limit", String(query.limit));
    if (query?.offset) params.set("offset", String(query.offset));
    return adminRequest<AdminUserSummary[]>(`/api/admin/users${params.size ? `?${params.toString()}` : ""}`);
  },
  giftUserDays: (userId: string, payload: { days: number; programId?: string; note?: string }) => adminRequest<AdminGiftDaysResponse>(`/api/admin/users/${encodeURIComponent(userId)}/gift-days`, {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  settings: () => adminRequest<AppSetting[]>("/api/admin/settings"),
  upsertSetting: (key: string, value: unknown, expectedUpdatedAt?: string | null) => adminRequest<AppSetting>(`/api/admin/settings/${encodeURIComponent(key)}`, {
    method: "PUT",
    body: JSON.stringify({ value, ...(expectedUpdatedAt !== undefined ? { expectedUpdatedAt } : {}) })
  }),
  telegramCommunity: () => adminRequest<TelegramCommunityAdminSnapshot>("/api/admin/telegram-community"),
  updateTelegramCommunityChat: (id: string, payload: TelegramCommunityChatUpdate) => adminRequest<{ chat: unknown }>(`/api/admin/telegram-community/chats/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  }),
  sendTelegramCommunityAnnouncement: (id: string, text: string) => adminRequest<{ ok: true }>(`/api/admin/telegram-community/chats/${encodeURIComponent(id)}/send`, {
    method: "POST",
    body: JSON.stringify({ text })
  }),
  uploadAssistantAvatar: async (file: Blob) => {
    if (!hasWindow()) throw new Error("Admin API is only available in the browser");
    const token = window.sessionStorage.getItem("levelup_admin_token") ?? "";
    const adminSession = window.sessionStorage.getItem("levelup_admin_session") ?? "";
    const res = await fetch(`${API_URL}/api/admin/assets/assistant-avatar`, {
      method: "POST",
      headers: {
        ...(token ? { "x-admin-token": token } : {}),
        ...(adminSession ? { "x-admin-session": adminSession } : {}),
        "Content-Type": file.type || "application/octet-stream"
      },
      body: file
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json() as Promise<{ ok: true; url: string; setting: AppSetting }>;
  },
  flags: () => adminRequest<FeatureFlag[]>("/api/admin/feature-flags"),
  upsertFlag: (key: string, enabled: boolean, payload?: unknown) => adminRequest<FeatureFlag>(`/api/admin/feature-flags/${encodeURIComponent(key)}`, {
    method: "PUT",
    body: JSON.stringify({ enabled, payload })
  }),
  prompts: () => adminRequest<PromptTemplate[]>("/api/admin/prompts"),
  promptDefaults: () => adminRequest<PromptTemplateInput[]>("/api/admin/prompts/defaults"),
  effectivePrompts: () => adminRequest<EffectivePromptTemplate[]>("/api/admin/prompts/effective"),
  upsertPrompt: (prompt: PromptTemplateInput) => adminRequest<PromptTemplate>("/api/admin/prompts", {
    method: "POST",
    body: JSON.stringify(prompt)
  }),
  promoCodes: () => adminRequest<PromoCode[]>("/api/admin/promo-codes"),
  upsertPromoCode: (promoCode: Omit<PromoCode, "id" | "redemptions" | "createdAt" | "updatedAt">) => adminRequest<PromoCode>("/api/admin/promo-codes", {
    method: "POST",
    body: JSON.stringify(promoCode)
  }),
  setPromoCodeActive: (id: string, active: boolean) => adminRequest<PromoCode>(`/api/admin/promo-codes/${encodeURIComponent(id)}/active`, {
    method: "PUT",
    body: JSON.stringify({ active })
  }),
  demoAccessCodes: () => adminRequest<DemoAccessCodeSummary[]>("/api/admin/demo-access-codes"),
  createDemoAccessCode: (payload: { label: string; expiresInDays?: number | null; maxSessions?: number | null }) => adminRequest<DemoAccessCodeCreated>("/api/admin/demo-access-codes", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  setDemoAccessCodeActive: (id: string, active: boolean) => adminRequest<DemoAccessCodeSummary>(`/api/admin/demo-access-codes/${encodeURIComponent(id)}/active`, {
    method: "PUT",
    body: JSON.stringify({ active })
  }),
  partnerPrograms: () => adminRequest<PartnerAffiliateProgramSummary[]>("/api/admin/partner-programs"),
  coachApplications: () => adminRequest<AdminCoachPartnershipLead[]>("/api/admin/coach-applications"),
  coachPlatform: () => adminRequest<AdminCoachPlatformSnapshot>("/api/admin/coaches/platform"),
  setCoachProfileStatus: (id: string, payload: { status: string; moderationNote?: string | null; featured?: boolean }) => adminRequest<{ profile: unknown }>(`/api/admin/coaches/${encodeURIComponent(id)}/status`, { method: "PATCH", body: JSON.stringify(payload) }),
  setCoachCatalogFeatured: (id: string, featured: boolean) => adminRequest<{ featured: boolean }>(`/api/admin/coaches/${encodeURIComponent(id)}/catalog`, { method: "PATCH", body: JSON.stringify({ featured }) }),
  createCoachPlanPrice: (id: string, payload: { amount: number; currency: string; migrationMode: "NEW_ONLY" | "NEXT_RENEWAL" }) => adminRequest<{ version: unknown }>(`/api/admin/coaches/plans/${encodeURIComponent(id)}/prices`, { method: "POST", body: JSON.stringify(payload) }),
  setCoachPlanOverride: (coachId: string, planId: string, payload: { amount: number; currency: string; active: boolean }) => adminRequest<{ override: unknown }>(`/api/admin/coaches/${encodeURIComponent(coachId)}/plan-overrides/${encodeURIComponent(planId)}`, { method: "PUT", body: JSON.stringify(payload) }),
  setCoachOfferStatus: (id: string, payload: { status: string; coachShareBps?: number; platformShareBps?: number; moderationNote?: string | null }) => adminRequest<{ offer: unknown }>(`/api/admin/coaches/offers/${encodeURIComponent(id)}/status`, { method: "PATCH", body: JSON.stringify(payload) }),
  setCoachRewardStatus: (id: string, payload: { status: string; moderationNote?: string | null }) => adminRequest<{ reward: unknown }>(`/api/admin/coaches/rewards/${encodeURIComponent(id)}/status`, { method: "PATCH", body: JSON.stringify(payload) }),
  updateCoachSitePlan: (id: string, payload: { setupAmount: number; monthlySupportAmount: number; currency: string; active: boolean }) => adminRequest<{ plan: unknown }>(`/api/admin/coaches/site-plans/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(payload) }),
  setCoachApplicationStatus: (id: string, status: CoachPartnershipLeadStatus) => adminRequest<AdminCoachPartnershipLead>(`/api/admin/coach-applications/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status })
  }),
  partnerCore: () => adminRequest<PartnerCoreAdminSnapshot>("/api/admin/partner-core"),
  partnerCommissionTerms: (target: PartnerCommissionTarget) => {
    const query = new URLSearchParams({ programId: target.programId });
    if (target.partnerAccountId) query.set("partnerAccountId", target.partnerAccountId);
    if (target.referralLinkId) query.set("referralLinkId", target.referralLinkId);
    return adminRequest<{ commissionTerms: PartnerCommissionTerm }>(`/api/admin/partner-core/commission-terms?${query}`);
  },
  updatePartnerCommissionTerms: (input: PartnerCommissionUpdate) => adminRequest<{ commissionTerms: PartnerCommissionTerm }>("/api/admin/partner-core/commission-terms", {
    method: "POST", body: JSON.stringify(input)
  }),
  setPartnerCorePartnerStatus: (id: string, status: "approved" | "suspended") => adminRequest<{ changed?: boolean }>(`/api/admin/partner-core/partners/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status })
  }),
  upsertPartnerProgram: (program: PartnerAffiliateProgramInput) => adminRequest<PartnerAffiliateProgramSummary>("/api/admin/partner-programs", {
    method: "POST",
    body: JSON.stringify(program)
  }),
  createPartnerReferralLink: (programId: string, channel: string) => adminRequest<PartnerReferralLinkSummary>(`/api/admin/partner-programs/${encodeURIComponent(programId)}/referral-links`, {
    method: "POST",
    body: JSON.stringify({ channel })
  }),
  partnerOffers: () => adminRequest<PartnerOfferSummary[]>("/api/admin/partner-offers"),
  upsertPartnerOffer: (offer: PartnerOfferInput) => adminRequest<PartnerOfferSummary>("/api/admin/partner-offers", {
    method: "POST",
    body: JSON.stringify(offer)
  }),
  syncPartnerOffers: () => adminRequest<{ synced: boolean; count: number }>("/api/admin/partner-offers/sync", {
    method: "POST",
    body: JSON.stringify({})
  }),
  setPartnerOfferStatus: (id: string, status: PartnerOfferStatus) => adminRequest<PartnerOfferSummary>(`/api/admin/partner-offers/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status })
  }),
  partnerRedemptions: () => adminRequest<PartnerRedemptionSummary[]>("/api/admin/partner-redemptions"),
  saveContent: (locale: string, value: unknown, expectedUpdatedAt?: string | null) => adminApi.upsertSetting(contentSettingKey(locale), value, expectedUpdatedAt)
};
