# ORKEN one-time report and bundle

## Catalog and administration

- `/admin/commercial`: report amount/currency and the ORKEN bundle editor.
- Report defaults: EUR 5, Stripe card checkout.
- Bundle defaults: EUR 12 or RUB 1,000, one full initial report, three calendar months of Navigator, one repeat full diagnostic during access.
- `starter_bundle` is one validated AppSetting object. Amounts are integers in cents/kopecks; months, repeat count, names and availability are editable.
- All bundle purchases are one-time. New EUR bundle orders use Stripe cards; new RUB bundle orders use the local BetaTransfer flow. No recurring billing is created. Existing Stripe subscriptions are not cancelled.
- Public offers show the EUR price and describe the included diagnostic in plain language. The payment screen selects by card issuer country, not provider or currency. Do not promise acceptance for every card; Belarusian cards have not been confirmed.
- The requested bundle is carried as `?offer=bundle` through diagnostics, sign-in and the payment return. A pending order takes precedence and preserves its original provider and price. Legacy bundle orders without a provider snapshot still use the original BetaTransfer request, including its cancel URL.
- Payment methods depend on Gate merchant country/currency/amount limits. The hosted checkout displays local conversion and the final quote; do not advertise universal card acceptance.

## Entitlements and invariants

- A bundle requires a signed-in durable user account. ORKEN persists its product/price/composition on Payment before requesting Gate checkout.
- Existing orders retain their price, currency, name, months and repeat count when admin changes the catalog. A pending order cannot be replaced by another product or currency.
- Only a signed matching settled callback activates access. Return URLs do not grant access. Duplicate callbacks do not extend access or duplicate grants.
- Access ends after the purchased number of calendar months from confirmed payment time (month-end dates are clamped in UTC).
- Navigator access uses the shared resolver, without overwriting trial, coach access, existing subscriptions, habits, XP or diagnostic history.
- Repeat diagnostics are claimed on `/pay/:analysisId` after successful generation, not at recording time. The serializable transaction consumes one credit and creates an account-owned zero-value Payment linked to the source bundle.
- Included diagnostics must be used while the source bundle is paid and unexpired. Already unlocked reports remain available after access expires. A failed diagnostic consumes nothing.
- Unused credits and access are visible in `/account` and Navigator settings. Multiple purchases are tracked independently, with earliest-expiring credits used first.

## Partner Core currency boundary

The integrated conversion contract has `paymentAmountCents` without currency; Core programs/ledger default to EUR. By explicit product-owner decision, RUB bundle commission uses the bundle's EUR catalog price captured as `bundleBaseEurAmount` when the order is created (default 1,200 euro cents). This is an agreed commercial basis, NOT a claim that RUB 1,000 was FX-converted into EUR 12. Later catalog edits cannot change this basis. Calculation and ledger remain in Core.

Legacy RUB orders without a captured basis stay FAILED with `CURRENCY_NORMALIZATION_REQUIRED` and are excluded from automatic retry. Never infer their historic basis from today's catalog. Migration `202611280002_bundle_commission_basis` backfills only EUR bundle orders from their actual EUR amount. Refund/dispute reconciliation remains subject to the provider/Gate supported callback contract; do not issue a financial refund merely by editing a local payment status.

## Verification and release

1. Generate Prisma; run backend build/tests, frontend build, `npm run security:audit`.
2. Run `starterBundle.postgres.test.ts` in an isolated PostgreSQL database whose URL contains `orken_bundle_test`, with `STARTER_BUNDLE_POSTGRES_TEST=true`. Apply all migrations to that database first. It checks real serializable credit races, ownership, expiry, refund exclusion and history preservation.
3. Check checkout and admin RU/EN at 360, 768, 1024 and 1440 px. Verify the admin editor persists its full object and new quotes reflect the update.
4. Back up production DB and keep running image IDs tagged for rollback. Use the actual current production base, including the report Payment Gate rollout.
5. Apply additive migration `202611280001_starter_bundle`. It deliberately changes the report catalog to EUR 5; it does not reprice existing Payment records. No user/progress tables are rewritten.
6. Deploy backend/worker/frontend with `PRUNE_DOCKER=false KEEP_RELEASES=0`. Check health, public catalog, admin auth boundary, session boundaries, signed-callback rejection and hosted Stripe/BetaTransfer checkout without making a real charge.
7. Roll back application images/source if needed, keeping the additive schema. Restore prior report catalog values explicitly from the backup if reversing the pricing decision. Never drop the new columns after accepting bundle payments.

Real acquiring/card authorization cannot be proven by simulated callbacks or unpaid checkout creation; final settlement requires a separately authorized real test payment.
