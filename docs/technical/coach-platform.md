# ORKEN Coach Platform

Last updated: 2026-09-15

This document is the implemented contract for the coach and client coaching surfaces. Do not invent replacement tables or move Partner Core data into ORKEN.

## Ownership Boundary

Partner Core remains the source of truth for partner accounts, login credentials, approval at the partner-program level, referral attribution, affiliate commission rules, global ledger, payout status, KYC, contracts, and payout details.

ORKEN stores product-specific coaching data only:

- `CoachProfile` and public ORKEN profile moderation;
- `CoachPlan`, versioned prices, individual overrides, and `CoachSubscription`;
- `CoachClientInvite` and `CoachClientRelationship`;
- services/orders, messages, assignments, coach-created habit assignments;
- coach sites, Calendly connection metadata and encrypted OAuth tokens;
- ORKEN Points rewards and atomic redemptions.

`CoachProfile.partnerCorePartnerId` references the Partner Core identity. ORKEN never stores a partner password, KYC, bank account, payout details, or a global affiliate ledger.

## Authentication And Consent

Catalog-initiated client applications and admin recommendations are described in [Coach Connections](coach-connections.md), including the `SELF_FUNDED` access boundary and migration.

- `/coach` provides both registration and login and shares the same Partner Core identity and ORKEN BFF session with `/partners`.
- Registration names are trimmed: `displayName` is 2-160 characters and `accountName` is 2-180 characters. The coach's practice name is optional; if blank, the frontend sends the display name as the account name. A non-empty short practice name is rejected in the form, not silently replaced. Passwords are 12-256 characters and are never trimmed. Invalid BFF registration/login bodies return a safe `400`, never a raw Zod exception or `500`; invalid requests never reach Core or create a session.
- Logout uses `POST /api/partners/portal/logout`: the Core token is revoked, the local BFF session is revoked, and both cookies are cleared.
- Partner Core does not currently expose a password-reset endpoint. The coach login therefore provides a support-assisted recovery action and never creates a local password or reset token in ORKEN.
- The browser receives only the ORKEN HttpOnly session cookie and double-submit CSRF cookie.
- The Core token remains encrypted in `PartnerPortalSession` on the backend.
- A coach can read a client only through an owned active relationship.
- Metrics/habits consent and journal consent are independent.
- After accepting an invitation, the client can exchange messages and complete assigned tasks in “My coach”. Experts can set an optional calendar deadline when assigning a task; both sides see the same date across time zones.
- The client card can show separately consented metrics and journal entries from a Navigator program started after the invitation was accepted.
- Signed-in experts receive journal access changes while the client card is open. Each long poll carries access state only, not journal contents. The client card clears its journal on revocation or loss of the connection and ignores responses from an earlier grant.
- A paid coaching order creates a `PENDING` relationship. It becomes `ACTIVE` only after the client explicitly enables metrics/habits access; payment never grants data consent automatically.
- Diagnostic reports, uploaded face images, audio, and raw diagnosis data are never loaded by coach endpoints.
- Multiple coaches per client are supported through independent relationships and consents.

## Access Resolution

`resolveHabitAccessForUser()` is the canonical access resolver. It recognizes:

- active B2C subscription;
- valid trial, including gifted or promo-extended access;
- active client-paid coaching;
- an active coach-paid relationship backed by an active/grace coach package.

Expired coach packages pause only `COACH_PAID` relationships. A client can continue through the normal B2C subscription without consuming the coach package.

## Backend Routes

Coach workspace:

- `GET /api/coach/workspace`
- `PATCH /api/coach/profile`
- `POST /api/coach/profile/avatar`
- `POST /api/coach/attribution`
- `GET /api/coach/clients/:relationshipId`
- `GET /api/coach/clients/:relationshipId/journal-access` (optional `after=0|1` for long polling)
- `POST /api/coach/invites`
- `POST /api/coach/clients/:relationshipId/messages`
- `POST /api/coach/clients/:relationshipId/assignments`
- `POST /api/coach/clients/:relationshipId/habits`
- `GET|POST /api/coach/services`
- `POST /api/coach/services/:id/submit-review`
- `POST /api/coach/subscription/checkout/:id`
- `POST /api/coach/subscription/change/:id`
- `POST /api/coach/subscription/portal`
- `POST /api/coach/sites/checkout/:id`
- `PATCH /api/coach/sites/:id`
- `POST /api/coach/sites/:id/verify-domain`
- `POST /api/coach/rewards`
- `GET /api/coach/calendly/connect`
- `GET /api/coach/calendly/callback`
- `GET /api/coach/calendly/event-types`

Client coaching:

- `GET /api/habits/coaching`
- `POST /api/habits/coaching/invitations/accept`
- `PATCH /api/habits/coaching/:relationshipId/consent`
- `POST /api/habits/coaching/:relationshipId/messages`
- `POST /api/habits/coaching/assignments/:id/complete`
- `POST /api/habits/coaching/habits/:id/decision`
- `GET /api/habits/progress`
- `GET /api/habits/archive/search`
- `GET /api/habits/coaching/orders/:id/booking`
- `POST /api/habits/coaching/rewards/:id/redeem`

Public and admin:

- `GET /api/coaches/config`, `/api/coaches`, `/api/coaches/:slug`
- `POST /api/coaches/services/:id/checkout`
- `GET /api/coach-sites/by-host`
- `POST /api/coach-sites/chat`
- `GET /api/admin/coaches/platform`
- moderation, plan price/version, individual override, service split, site-price, and reward routes under `/api/admin/coaches/*`

## Commerce Rules

- Packages count only active `COACH_PAID` clients.
- A coach can switch between fixed packages in the cabinet. ORKEN rejects a downgrade when occupied coach-funded seats exceed the target limit.
- Package changes update the Stripe subscription without proration: the new seat limit is available immediately and the new recurring price is charged on the existing renewal date.
- Payment-method changes, invoice history, and cancellation at the end of the paid period use a short-lived Stripe Billing Portal session. Card data never passes through ORKEN.
- Service publication is blocked unless coach and platform shares total exactly 10,000 basis points.
- Plan price edits create immutable `CoachPlanPriceVersion` records.
- `NEW_ONLY` keeps current subscriptions unchanged.
- `NEXT_RENEWAL` updates the Stripe subscription item with no proration and updates the local snapshot only after that subscription succeeds.
- Consultations enter `AWAITING_BOOKING`; the booking deadline is seven days after payment.
- The maintenance sweep requests an automatic refund when the booking deadline expires.
- Cancellation cutoff and refund percentage are stored in `AppSetting` and editable in `/admin/coaches`.
- Partner Core events use stable keys such as `orken:coach-service:*`, `orken:coach-package-invoice:*`, and `orken:coach-refund:*`.
- Coach-service payouts require `COACH_PAYOUT_PARTNER_CORE_PROGRAM_ID`, a published project-scoped Core program configured for 100% pass-through. ORKEN creates/caches a coach-owned referral link for that program; Core remains its source of truth.
- A referred coach stores only the immutable referral-code pointer locally. Each package invoice sends that code so the Core program can apply its configured lifetime commission.

Stripe webhook events used by the shared payment endpoint:

- `checkout.session.completed`
- `invoice.paid` / `invoice.payment_succeeded`
- `charge.refunded`
- `customer.subscription.updated` / `customer.subscription.deleted`

## Scheduling, Calendars, And Telegram

`CoachScheduleSettings` is the source of truth for the selected provider, timezone, slot duration, buffers, minimum notice, booking horizon, weekly rules, and date exceptions. `CoachAppointment` is the product-owned booking record for every provider. The production coach cabinet currently exposes only the built-in `ORKEN` provider so a coach can start without external setup.

- `ORKEN` requires no external account. The client picks an available slot inside Coaching Hub.
- `GOOGLE` reads busy intervals through FreeBusy and creates an attendee event with a Google Meet link. OAuth tokens are encrypted on the backend. ORKEN remains the source of truth; calendar writes are an adapter.
- `CALENDLY` redirects the client to the approved event type. Webhooks and the existing 30-minute reconciliation job write the resulting meeting into `CoachAppointment`.

Google and Calendly adapters remain backend capabilities but are intentionally hidden from the current production UI. Re-enable them only after credentials and the complete booking flow are production-tested.

Google OAuth needs `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`, and `GOOGLE_CALENDAR_REDIRECT_URI`. Calendly uses its existing OAuth variables. Both integrations use the high-entropy backend-only `COACH_INTEGRATION_TOKEN_ENCRYPTION_SECRET`; `CALENDLY_TOKEN_ENCRYPTION_SECRET` remains a compatibility fallback for existing installations.

The existing ORKEN Telegram bot handles `start=coach_<slug>`. It exposes only the approved public coach profile and services until a user is authenticated through the existing account-link flow. No per-coach bot tokens are used.

## Frontend Surfaces

The expert workspace and the Navigator/Coaching Hub show an in-app notification inbox.
Clients receive new assignment, feedback and due-soon notifications; experts receive
client replies and assignment completions. A reminder becomes visible 24 hours before
the stored deadline and is hidden when the assignment is completed, overdue or no longer active.
New assignments inside that window include their deadline in the assignment notification
instead of creating an immediate duplicate. Other events are not replayed by the migration.

The inbox is scoped to the signed-in recipient and active relationships. It refreshes
while the page is visible and on focus. Message text and journals are not copied to the
inbox. The APIs are
`GET /api/coach/notifications` and `GET /api/habits/coaching/notifications`, with
`POST .../read` accepting either `{ id }` or `{ all: true }`.

The same five events go to the common ORKEN bot in a private Telegram chat if that
recipient is linked and notifications are enabled. Telegram sends only the event
label and an ordinary link to the corresponding cabinet (no one-time login, names,
message text, task titles, or diary data). Clients use their existing personal link
or connect from Coaching Hub; experts bind the bot separately in the expert cabinet's
Telegram section. Both can pause coaching alerts; experts can also remove their
link. The bot's `/stop` disables alerts until explicitly re-enabled or reconnected.
Daily Navigator reminders have a separate preference. The worker claims due rows
from the notification table every 20 seconds and retries transient failures. It does
not replay past inbox events, and it rechecks the relationship and deadline on send.

- `/coach` - coach workspace.
- `/partners` - Partner Core finance and referral portal.
- `/for-coaches` - public B2B positioning and backend-driven pricing.
- `/coaches` and `/coaches/:slug` - moderated public catalog.
- `/habits/progress`, `/habits/archive`, `/habits/coaching` - client analytics, history, and Coaching Hub.
- `{slug}.orken.life` or a verified Premium custom domain - coach site.

## Release Controls

- `coach_workspace` enables the workspace release.
- `coach_packages_commerce` gates monthly coach package checkout and is enabled after Stripe subscription webhooks are verified.
- `coach_sites_commerce` gates coach-site setup and support checkout and is enabled after Stripe subscription webhooks are verified.
- `coach_services_commerce` gates client purchases of coaching and consultations. It remains disabled until Partner Core payout routing and the selected booking provider are production-tested.

Do not use the legacy `coach_commerce` flag for new routes. Do not enable `coach_services_commerce` until Stripe, Partner Core payouts, and ORKEN/Google/Calendly booking smoke tests pass.

The main `/for-coaches` positioning fields are stored in `AppSetting.coach_public_content_ru` and edited under `/admin/coaches` -> `Публичная страница`. Package and site prices are always read from the active backend price records, never from the public page bundle.

## Production Checklist

### Coach Moderation

- In `/admin/coaches`, use **Profiles** or **Services**, filter by status/name, then **Review**. The private dialog displays the full biography, avatar/cover, specializations, languages, owner, service description, price and payment model without publishing the record.
- **Approve** publishes eligibility; paid services require an explicitly configured 10,000-basis-point revenue split. Included services do not require a split. A service of an unapproved coach stays out of the public catalog.
- **Request changes** uses the existing `DRAFT` status with `moderationNote`; **Reject** uses `REJECTED`; suspension uses `SUSPENDED` for profiles and `PAUSED` for services. All three negative decisions require a non-empty comment, up to 1,000 characters, on both the UI and backend. Decisions are recorded in `AdminAuditLog`.
- The coach sees profile feedback in `/coach` and service feedback in **Services**. They can edit the service, save the draft and resubmit. Submitting a paid service does not require a split; approving/selling it still does. Profile saves/uploading a new avatar queue another review. Saving/resubmitting clears the previous comment; approval clears it as well. Audit entries preserve the earlier decision.
- The admin snapshot includes rejected/paused services so they remain reviewable. Preview uses the existing admin-only snapshot; there is no public preview bypass or new API route.
- Public coach responses omit moderation comments and revenue splits. Unapproved profiles cannot be accessed through the catalog, profile URL, coach-site host lookup or public coach-site chat. Owners/admins receive private details through their existing authenticated endpoints.
- No new tables, migrations or Partner Core account data are introduced. Before deployment, run backend tests, type checks, localization checks, production build and the coach moderation browser tests. Smoke an admin review, coach correction/resubmission and unauthenticated public access after release.

### Infrastructure

1. Apply `20260812190000_coach_platform`, `20260813090000_split_coach_commerce_flags`, and `20260813153000_coach_scheduling` with `prisma migrate deploy`, then run `prisma generate`.
2. Keep ORKEN scheduling as the only provider in the current coach UI. Configure backend-only Google and/or Calendly OAuth credentials only before explicitly restoring those providers, plus a high-entropy integration token encryption secret.
3. Configure a published 100% coach-payout program in Partner Core and set `COACH_PAYOUT_PARTNER_CORE_PROGRAM_ID`.
4. Subscribe the existing Stripe webhook to the events listed above.
5. Configure wildcard DNS and TLS for `*.orken.life` at the reverse proxy/CDN.
6. Keep `COACH_CUSTOM_DOMAIN_ROUTING_ENABLED=false` until the proxy can provision custom-host TLS.
7. For custom domains, route verified hosts to the same frontend and set `COACH_SITE_PRIMARY_HOSTS` so primary ORKEN hosts are never rewritten.
8. Verify Partner Core project scope is exactly `orken-life` and service credentials remain backend-only.
9. Run unit tests, frontend production build, and smoke the full coach purchase/booking/refund path.
10. Enable `coach_workspace`, package and site commerce first. Enable service commerce only after the payout and booking checks pass.

External DNS, CDN, custom-domain TLS issuance, Stripe credentials, and Google/Calendly OAuth applications are infrastructure operations and are not created by the application migration.
