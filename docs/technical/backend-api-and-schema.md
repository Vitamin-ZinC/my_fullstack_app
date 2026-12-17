# Backend API And Schema Reference

Last updated: 2026-10-30

This is the implemented backend reference. Do not invent tables or endpoints beyond this list without implementing them.

## Prisma Models

Current models in `apps/backend/prisma/schema.prisma`:

- `User`
- `LoginToken`
- `Session`
- `Analysis`
- `Payment`
- `PromoCode`
- `MediaAsset`
- `Report`
- `PromptTemplate`
- `AppSetting`
- `FeatureFlag`
- `AnalyticsEvent`
- `WebTrafficVisit`
- `WebTrafficPageView`
- `WebTrafficConversion`
- `JobEvent`
- `AdminAuditLog`
- `HabitDefinition`
- `HabitProgram`
- `HabitEnrollment`
- `HabitCheckin`
- `HabitInsight`
- `HabitDailyMetric`
- `HabitRewardEvent`
- `HabitDailyTask`
- `HabitWeekSummary`
- `HabitNavigatorThread`
- `HabitNavigatorMessage`
- `TelegramAccount`
- `TelegramLinkToken`
- `TelegramWebLoginToken`
- `HabitNotificationPreference`
- `FounderIntakeItem`
- `PartnerAffiliateProgram`
- `PartnerReferralLink`
- `PartnerAttribution`
- `PartnerEvent`
- `PartnerOffer`
- `PartnerOfferRedemption`
- `InternalWalletTransaction`
- `PartnerPortalSession`

Current enums:

- `AnalysisStatus`
- `PaymentStatus`
- `PromoDiscountType`
- `UserRole`
- `UserStatus`
- `MediaAssetType`
- `MediaAssetStatus`
- `ReportTier`
- `PromptStatus`
- `AuthTokenPurpose`
- `HabitProgramStatus`
- `HabitEnrollmentStatus`
- `PartnerCustomerBonusType`
- `PartnerCommissionModel`
- `PartnerCommissionWindow`
- `PartnerProgramStatus`
- `PartnerBonusStatus`
- `PartnerEventStatus`
- `PartnerEventType`
- `PartnerOfferStatus`
- `PartnerRedemptionStatus`

## Partner Commission Management

`GET` and `POST /api/admin/partner-core/commission-terms` proxy versioned
program/partner/link terms to Partner Core after authenticating the ORKEN
administrator. Bootstrap and partner me/dashboard expose sanitized read-only
`commissionTerms` arrays. No local commission schema or migration is added.
See [Partner Commissions](partner-commissions.md) for scopes, payloads and smoke checks.

## Account Email Security

`User.email` is normalized on registration. Migration `202610300001_account_email_security`
adds a unique SQL index on `lower(btrim(email))` and stops on legacy duplicates rather
than merging accounts. Existing IDs, reports, habits and XP are preserved.

`User.emailVerifiedAt` remains nullable: new users can use their cabinet immediately.
New fields `welcomeEmailPendingAt` and `welcomeEmailSentAt` control the verified-only
welcome email queue. Existing users are not automatically enrolled.

`LoginToken.purpose` supports `MAGIC_LOGIN`, `EMAIL_VERIFY` and `PASSWORD_RESET`.
Only token hashes are stored; verification/reset tokens are single-use and expire.
Password reset revokes existing sessions. These are ORKEN B2C accounts, not Partner
Core partner/expert credentials. See [content and account email](content-and-account-email.md)
for payloads, retention, deployment and delivery checks.

## Habits Schema Summary

### `HabitDefinition`

Reusable habit catalog item.

Key fields:

- `slug`
- `cycle`
- `week`
- `title`
- `focus`
- `essence`
- `practice`
- `why`
- `book`
- `zone`
- `active`

### `HabitProgram`

User/session habit program.

Key fields:

- `userId`
- `sessionId`
- `analysisId`
- `status`
- `source`
- `title`
- `weakZone`
- `archetype`
- `topRole`
- `careerAction`
- `finalInsight`
- `profile`
- `startedAt`
- `currentCycle`
- `currentWeek`
- `currentSortOrder`
- `trialStartedAt`
- `trialEndsAt`
- `weeklyFreezes`
- `xp`

Relations:

- `enrollments`
- `checkins`
- `insights`
- `dailyMetrics`
- `rewards`
- `dailyTasks`
- `weekSummaries`
- `navigatorThreads`
- `notificationPreference`

### `HabitEnrollment`

Concrete weekly habit inside a program.

Key fields:

- `programId`
- `habitDefinitionId`
- `title`
- `focus`
- `essence`
- `practice`
- `why`
- `book`
- `zone`
- `week`
- `cycle`
- `sortOrder`
- `status`
- `startedAt`
- `completedAt`

Relations:

- `checkins`
- `dailyTasks`
- `weekSummaries`

### `HabitCheckin`

Daily completion marker.

Key fields:

- `programId`
- `enrollmentId`
- `date`
- `completed`
- `note`
- `energy`
- `clarity`
- `stability`

Unique behavior: one checkin per enrollment/date.

### `HabitDailyMetric`

Daily state snapshot.

Key fields:

- `programId`
- `date`
- `energy`
- `clarity`
- `stability`

Unique behavior: one metric per program/date.

### `HabitInsight`

User insight or system insight.

Key fields:

- `programId`
- `enrollmentId`
- `text`
- `source`
- `createdAt`

### `HabitRewardEvent`

XP/reward event.

Key fields:

- `programId`
- `type`
- `label`
- `xp`
- `createdAt`

### `HabitDailyTask`

Persisted 7-day task plan for a concrete habit week.

Key fields:

- `programId`
- `enrollmentId`
- `date`
- `dayIndex`
- `title`
- `taskText`
- `microAction`
- `whyToday`
- `completedAt`
- `xpAwarded`

Unique behavior: one task per program/enrollment/dayIndex.

### `HabitWeekSummary`

Persisted archive summary for a completed, softly advanced, or frozen week.

Key fields:

- `programId`
- `enrollmentId`
- `cycle`
- `week`
- `checkinsDone`
- `completionMode`
- `summary`
- `pingviFeedback`
- `rewardLabel`
- `xpAwarded`

Unique behavior: one summary per program/enrollment.

### `HabitNavigatorThread` / `HabitNavigatorMessage`

Pingvi chat persistence.

Threads can belong to a program, user, or session.

Messages store:

- `threadId`
- `role`
- `text`
- `model`
- `channel`
- `createdAt`

`channel` is `"WEB"` by default and `"TELEGRAM"` for messages written by the Telegram bot. Web Pingvi and Telegram Pingvi use the same `HabitNavigatorThread` / `HabitNavigatorMessage` storage.

### `TelegramAccount`

Telegram chat identity linked to an ORKEN user or guest session.

Key fields:

- `userId`
- `sessionId`
- `telegramUserId`
- `chatId`
- `username`
- `firstName`
- `lastName`
- `status`
- `linkedAt`
- `lastSeenAt`

Unique behavior: one account per `telegramUserId`.

### `TelegramLinkToken`

Short-lived one-time token for native web-to-Telegram linking.

Key fields:

- `tokenHash`
- `userId`
- `sessionId`
- `programId`
- `expiresAt`
- `usedAt`

Never store or return the raw token after creation; only the SHA-256 hash is persisted.

### `TelegramWebLoginToken`

Short-lived one-time token for Telegram-to-web login links generated by the bot keyboard.

Key fields:

- `tokenHash`
- `telegramUserId`
- `userId`
- `sessionId`
- `expiresAt`
- `usedAt`

The raw token is passed only in the public web URL as `telegramLogin=<token>` and is exchanged by `POST /api/telegram/web-login/verify`. The frontend removes it from the URL after a successful exchange.

### `HabitNotificationPreference`

Per-program Telegram reminder settings.

Key fields:

- `programId`
- `telegramEnabled`
- `reminderTime`
- `timezone`
- `quietHoursStart`
- `quietHoursEnd`
- `motivationFrequency`
- `lastReminderAt`

Unique behavior: one notification preference row per habit program.

## Runtime App Settings

Runtime settings are stored in `AppSetting` and edited through the admin settings API/UI. Current implemented keys:

- `site_texts_<locale>` - localized text override object for a locale, for example `site_texts_ru`.
- `enabled_locales` - enabled locale codes, for example `["ru","en"]`.
- `default_locale` - default locale code, for example `"ru"`.
- `report_price_amount` - report price in minor currency units.
- `report_price_currency` - report price currency.
- `habit_subscription_price_amount` - habits subscription price in minor currency units.
- `habit_subscription_price_currency` - habits subscription currency.
- `habit_trial_days` - habits trial duration in days.
- `habit_week_summary_mode` - `"rule"` or `"llm"` for completed/frozen week summaries.
- `habit_week_summary_model` - OpenAI-compatible chat model used when `habit_week_summary_mode` is `"llm"`.
- `habit_navigator_temperature` - Pingvi chat temperature, clamped between `0` and `1` by backend settings resolution.
- `telegram_rate_limit_window_ms` - Telegram chat rate-limit window in milliseconds.
- `telegram_rate_limit_max` - Telegram messages allowed per rate-limit window.
- `telegram_reminder_template` - Telegram reminder message template. Supported placeholders: `{{habitTitle}}`, `{{taskText}}`, `{{metricText}}`.
- `telegram_web_login_enabled` - enables short-lived Telegram-to-web login links in bot keyboards.

Week summary LLM mode is optional and always falls back to rule-based summaries if the provider fails.

`traffic_analytics_enabled` is the boolean first-party web analytics switch (default
true). Collection additionally requires browser consent. See
[Web Traffic Analytics](web-traffic-analytics.md) for retention and conversion semantics.

## Implemented API Endpoints

### Auth

- `POST /api/auth/guest`
- `GET /api/auth/session`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/magic-link/request`
- `POST /api/auth/magic-link/verify`
- `POST /api/auth/password/reset/request`
- `POST /api/auth/password/reset/confirm`
- `POST /api/auth/email/verification/request`
- `POST /api/auth/email/verification/confirm`
- `POST /api/auth/logout`

### Me / Account

- `GET /api/me`
- `GET /api/me/reports`

### Analyses / Reports / Uploads

- `POST /api/analyses`
- `POST /api/analyses/:id/confirm`
- `GET /api/analyses/:id/status`
- `GET /api/analyses/:id/report/free`
- `GET /api/analyses/:id/report/full`
- `POST /api/analyses/:id/report/full/retry` - retry a failed generation with the same confirmed access.

New diagnoses mark the premium tier as deferred when the production setting
`deferred_premium_reports_enabled` is enabled. The free report is published
independently. The worker polls for ready diagnoses with a succeeded payment
(including promo and package credits) and enqueues an idempotent premium job.
While waiting, the full-report API returns `PREMIUM_REPORT_PENDING`; after
terminal failure it returns `PREMIUM_REPORT_FAILED`. Retry increments only the
generation revision, not a payment or a package credit. Existing reports are
not regenerated. Prepared audio evidence can be reused for one hour, then the
worker uses the saved source uploads without asking the user to upload again.
- `POST /api/analyses/:id/contact`
- `GET /api/analyses/:id/stream`
- `PUT /api/uploads/:key`
- `GET /api/uploads/:key`
- `PUT /api/dev/uploads/:key`
- `POST /api/dev/analyses/:id/complete`

### Habits

- `GET /api/habits/config`
- `GET /api/habits/me`
- `POST /api/habits/enroll-from-report/:analysisId`
- `POST /api/habits/start`
- `POST /api/habits/metrics`
- `POST /api/habits/checkins`
- `POST /api/habits/insights`
- `PATCH /api/habits/settings`
- `POST /api/habits/advance`
- `POST /api/habits/freeze`
- `POST /api/habits/navigator`
- `POST /api/habits/daily-task-variant`

### Telegram

- `GET /api/telegram/status?programId=<programId>`
- `POST /api/telegram/link-token`
- `PATCH /api/telegram/preferences`
- `POST /api/telegram/web-login/verify`
- `POST /api/telegram/webhook/:secret`

Telegram endpoints use the existing ORKEN session for web calls. The webhook maps Telegram users through `TelegramAccount` and uses the shared habit navigator service for Pingvi answers.

### Partner Core / Rewards

Partner Core is the source of truth for partner accounts, approval status, offer ownership, referral links, redemptions, ledger, payouts, KYC/contracts, and cross-project history.

ORKEN stores only its local project slice:

- user attribution: `userId -> referralCode / partnerCorePartnerId`;
- fact of customer bonus issuance;
- internal wallet balance/spend transactions;
- user entitlements/coupons/access issued by ORKEN;
- local read model/cache for Partner Core reward placements.

Implemented user routes:

- `GET /api/partners/marketplace`
- `POST /api/partners/offers/:id/redeem`

Implemented admin routes:

- `GET /api/admin/partner-programs`
- `POST /api/admin/partner-programs`
- `POST /api/admin/partner-programs/:id/referral-links`
- `GET /api/admin/partner-offers`
- `POST /api/admin/partner-offers`
- `PATCH /api/admin/partner-offers/:id/status`
- `POST /api/admin/partner-offers/sync`
- `GET /api/admin/partner-redemptions`
- `GET /api/admin/partner-core`
- `PATCH /api/admin/partner-core/partners/:id/status`

Important implementation files:

- `apps/backend/src/services/partnerCore.ts`
- `apps/backend/src/routes/partners.ts`
- `apps/frontend/app/admin/page.tsx`
- `apps/frontend/app/habits/page.tsx`

Do not create a local `partners` source-of-truth table in ORKEN. A local cache/read model is allowed only for ORKEN-specific display and redemption state.

#### Partner portal BFF routes

These routes are served by ORKEN and call Partner Core only server-to-server. They
are not a replacement for Partner Core account APIs.

- `POST /api/partners/portal/register`
- `POST /api/partners/portal/login`
- `POST /api/partners/portal/logout`
- `GET /api/partners/portal/me`
- `GET /api/partners/portal/dashboard`
- `GET /api/partners/portal/referral-links`
- `POST /api/partners/portal/referral-links`
- `GET /api/partners/portal/offers`
- `POST /api/partners/portal/offers`
- `POST /api/partners/portal/offers/:offerId/submit-review`
- `GET /api/partners/portal/ledger`
- `GET /api/partners/portal/payouts`

Portal writes require a valid ORKEN portal session plus `x-partner-csrf` matching
the non-HttpOnly CSRF cookie. The session cookie itself is HttpOnly. Core opaque
session tokens are encrypted server-side and are never returned in API responses.

`PartnerAttribution` may cache `partnerCorePartnerId` returned by Partner Core for
an ORKEN referral signup. It remains a local attribution pointer, not a partner
record.

### Payments

- `GET /api/payments/config`
- `POST /api/payments/create-intent`
- `POST /api/payments/create-checkout-session`
- `POST /api/webhooks/stripe`
- `POST /api/webhooks/payment-gate` - signed settlement for Gate-routed report orders only.

With `REPORT_PAYMENT_GATE_ENABLED=true`, new one-time report orders use a
server-only Gate checkout key and one stable local `Payment` order with its own
Gate checkout ID. Returning from the hosted checkout only waits for the
verified callback; it never unlocks a report. Partial or unpaid events cannot
fulfill an order. Existing Stripe attempts and subscriptions keep the legacy
webhook. Set a separate `REPORT_PAYMENT_GATE_CALLBACK_SECRET`; turning the flag
off stops new Gate orders but existing attempts still need the callback.

### Content / Events

- `GET /api/content/:locale`
- `POST /api/events`
- `GET /api/traffic/config` - public collection switch and retention, no identities.
- `POST /api/traffic/views` - strict consent-based anonymous page-template event.

### Protected Technical Documentation

- `POST /api/docs/handoff`
- `POST /api/docs/intake`
- `POST /api/docs/intake/list`
- `POST /api/docs/intake/status`
- `POST /api/docs/bridge/callback`

Request body:

- `password`

`/api/docs/handoff` returns the whitelisted Markdown files from `docs/technical` only after password verification. The password is read from `DOCS_ACCESS_PASSWORD`; if it is absent, backend falls back to `ADMIN_API_TOKEN`.

`/api/docs/intake` accepts founder bug reports/tasks/ideas from the protected `/docs` mini chat. The backend treats submitted text as untrusted content, splits bullet/numbered lists into separate tasks, masks likely secrets, classifies safety risks, recognizes greetings/questions as `ANSWER_ONLY`, asks clarifying questions for incomplete work as `CLARIFY_FIRST`, rejects destructive/backdoor/secret-exfiltration instructions as `REJECTED`, appends the sanitized audit to `.runtime/uploads/founder-task-intake.md`, and queues only concrete `TAKE_NOW` items in `.runtime/uploads/founder-task-queue.md`. High-risk work is `REVIEW_REQUIRED` and is not queued.

Founder intake is also persisted in `FounderIntakeItem`. Items have `priority=NORMAL|URGENT`; urgent can be submitted explicitly or detected from words such as urgent/asap/срочно/критично and production/payment failure signals. `/api/docs/intake/list` returns the protected inbox for the separate `/founder-chat` page. `/api/docs/intake/status` changes `codexStatus` to `ACKNOWLEDGED`, `IN_PROGRESS`, `DONE`, `IGNORED`, etc. `POST /api/docs/bridge/callback` is for an external Codex bridge and requires `Authorization: Bearer <CODEX_BRIDGE_WEBHOOK_SECRET>`. The outbound bridge webhook is configured only through environment variables:

- `CODEX_BRIDGE_WEBHOOK_URL`
- `CODEX_BRIDGE_WEBHOOK_SECRET`

Admin-editable settings:

- `codex_bridge_enabled` - boolean. Defaults to enabled only when `CODEX_BRIDGE_WEBHOOK_URL` exists.
- `codex_bridge_dispatch_decisions` - array of decisions to send to the bridge. Default: `TAKE_NOW`, `CLARIFY_FIRST`, `REVIEW_REQUIRED`, `ANSWER_ONLY`.

The bridge payload is sanitized and analysis-only. It must not execute shell, git, deploy, SQL, or filesystem actions from founder text.

Local watcher for this workstation:

- `scripts/watch-founder-inbox.ps1`
- reads `.runtime/docs-access-password.txt`
- polls `POST /api/docs/intake/list`
- remembers seen item ids in `.runtime/founder-inbox-watcher-seen.json`
- emits JSON with new urgent/queued items for Codex automation

### Admin

- `POST /api/admin/login`
- `GET /api/admin/stats`
- `GET /api/admin/reports/business?days=30` - protected management report for users, diagnostics, one-time report payments, habits subscriptions/access types, coach applications, and local partner events. `days` accepts `1..3650`.
- `GET /api/admin/reports/traffic?days=30` - protected aggregate opt-in traffic report, `1..180` UTC calendar days. Operational business totals are separate from visit attribution.
- `GET /api/admin/analyses`
- `GET /api/admin/settings`
- `PUT /api/admin/settings/:key`
- `GET /api/admin/feature-flags`
- `PUT /api/admin/feature-flags/:key`
- `GET /api/admin/prompts`
- `GET /api/admin/prompts/defaults`
- `GET /api/admin/prompts/effective` - resolved runtime versions and their `database` or `default` source.
- `POST /api/admin/prompts`
- `GET /api/admin/promo-codes`
- `POST /api/admin/promo-codes`
- `PUT /api/admin/promo-codes/:id/active`
- `GET /api/admin/partner-programs`
- `POST /api/admin/partner-programs`
- `POST /api/admin/partner-programs/:id/referral-links`
- `GET /api/admin/partner-offers`
- `POST /api/admin/partner-offers`
- `PATCH /api/admin/partner-offers/:id/status`
- `POST /api/admin/partner-offers/sync`
- `GET /api/admin/partner-redemptions`
- `GET /api/admin/partner-core`
- `PATCH /api/admin/partner-core/partners/:id/status`
- `GET /api/admin/audit-log`

The business report classifies habits access from persisted evidence instead of inventing plan records: Stripe subscription, applied Partner Core bonus, `user.gift_days` admin audit, standard trial, or free access. The current paid product is reported as `HABITS_MONTHLY`. MRR/ARR are estimates based on active Stripe-linked programs multiplied by the current `habit_subscription_price_amount`; Orken does not yet persist a separate subscription invoice ledger, so these values must not be treated as recognized revenue.

## Shared Contracts

Shared API types live in:

- `packages/contracts/src/index.ts`

Important habit contracts:

- `AdminBusinessReport`
- `AdminTrafficReport`
- `HabitConfigResponse`
- `HabitDefinitionSummary`
- `HabitCycleSummary`
- `HabitCheckinSummary`
- `HabitEnrollmentSummary`
- `HabitInsightSummary`
- `HabitDailyMetricSummary`
- `HabitRewardSummary`
- `HabitDailyTaskSummary`
- `HabitWeekSummary`
- `HabitProgramSummary`
- `HabitLatestReport`
- `HabitMeResponse`
- `HabitProgramResponse`
- `HabitNavigatorResponse`
- `TelegramAccountSummary`
- `HabitNotificationPreferenceSummary`
- `TelegramStatusResponse`
- `TelegramLinkTokenResponse`
- `TelegramPreferenceResponse`
- `TelegramWebLoginResponse`
- `PartnerReferralLinkSummary`
- `PartnerAffiliateProgramInput`
- `PartnerAffiliateProgramSummary`
- `PartnerOfferInput`
- `PartnerOfferSummary`
- `PartnerRedemptionSummary`
- `PartnerMarketplaceResponse`
- `PartnerOfferRedemptionResponse`
- `PartnerCoreEmbeddedSessionResponse`

If a frontend feature needs a field not present in these contracts, update contracts and backend serialization first.

## Explicitly Not Implemented Yet

These names appear in external references but are not current Prisma models/routes:

- `weekly_plans`
- `habit_logs`
- `pingvi_memory`
- `habit_navigator_memory`
- `subscriptions` as a habits-specific table
- `/api/habits/dashboard`
- `/api/habits/path`
- `/api/habits/weekly-plan`
- `/api/habits/daily-task`
- `/api/habits/complete-day`
- `/api/habits/complete-week`
- `/api/habits/soft-complete-week`
- `/api/habits/freeze-week`
- `/api/habits/archive`
- `/api/habits/rewards`
- `/api/pingvi/context`
- `/api/pingvi/chat`
- `/api/telegram/open-webapp`
- `/api/telegram/login-link`
- `/api/docs/*` endpoints other than `/api/docs/handoff`
- `/api/onboarding/diagnostic-route`
- `/api/onboarding/quiz-route`
- `/api/subscription/payment-method`
- `/api/subscription/status`

Do not use these in frontend or prompts unless implemented through schema, contracts, backend routes, API wrapper, UI, and tests.

## Where To Add New Things

### Diagnosis And Habit Progress Identity

`POST /api/habits/enroll-from-report/:analysisId` updates the current ACTIVE
`HabitProgram` in place. It must not create a new program or trial when the owner
already has one. Only diagnostic recommendation fields and the diagnostic part
of `profile` are updated; name/avatar, enrollments, check-ins, XP, reminders,
rank history and subscription fields are retained. The first manual-to-report
personalization awards 20 XP once; subsequent reports do not award startup XP.
Opening the same or an older analysis does not roll back recommendations.

Manual starts and report activation share a PostgreSQL transaction-scoped owner
lock in `habitProgramIdentity.ts`. Signed-in owners are scoped by `userId`;
guest owners by `sessionId` with `userId = null`. Archived programs cannot be
mutated through the habits routes.

Diagnostic history is stored as separate `Analysis` records and exposed by the
existing `GET /api/me/reports` (latest 50), shown in `/account`. Updating a program's
`analysisId` does not delete or overwrite earlier reports. No schema migration
is needed for this fix.

For legacy duplicate ACTIVE programs, use the conservative recovery utility:

```text
node apps/backend/dist/scripts/recoverHabitPrograms.js
node apps/backend/dist/scripts/recoverHabitPrograms.js --apply
```

The first command is dry-run. Before `--apply`, take a production backup and pause
backend/worker writes. The utility uses the latest program as the canonical one,
maps catalog enrollments, consolidates check-ins and metrics, transfers insights,
earned reward events, wallet references and navigator threads, preserves historical
ranks and the farthest week, then archives older programs. It never deletes analyses
or programs, never starts a fresh trial and checks XP conservation in the transaction.
Original check-ins, metrics and conflicting summaries remain in archived programs.
Profiles with subscriptions, coaching dependencies, owner or catalog mismatches
are skipped for manual review. Reruns ignore already archived duplicates.

Regression tests: `habitProgramIdentity.test.ts`, `habitProgramRecovery.test.ts`.
`habitProgramPersistence.test.ts` additionally runs against PostgreSQL when
`HABIT_PROGRAM_TEST_DATABASE_URL` is supplied. Its synthetic fixtures are enclosed
in transactions that always roll back, including on assertion failures.

For new persisted backend state:

1. Add Prisma model/fields in `apps/backend/prisma/schema.prisma`.
2. Create a migration under `apps/backend/prisma/migrations`.
3. Generate Prisma client.
4. Update route/service logic.
5. Update `packages/contracts/src/index.ts`.
6. Update frontend `apps/frontend/lib/api.ts`.
7. Update UI.
8. Add tests.

For new report prompt behavior:

1. Update `apps/backend/src/services/reportPrompts.ts`.
2. Update tests in `apps/backend/src/services/reportPrompts.test.ts`.
3. Consider admin `PromptTemplate` migration/versioning if it should be editable.
4. Bump the bundled prompt version. Production deploy runs `prompts:sync`, which persists a missing bundled version without overwriting a same-version custom prompt.
5. Keep the segmented JSON schemas and the final `ReportFull` contract aligned. Do not expose completion telemetry in report responses.

For new Pingvi behavior:

1. Update `apps/backend/src/services/habitNavigator.ts`.
2. Keep LLM calls backend-side.
3. Add prompt safety tests if adding memory/context.
4. Do not rely on frontend-only context for authoritative user state.
