ALTER TABLE "Payment"
  ADD COLUMN "productCode" TEXT NOT NULL DEFAULT 'REPORT',
  ADD COLUMN "bundleName" TEXT,
  ADD COLUMN "bundleNavigatorMonths" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "bundleRepeatCredits" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "bundleRepeatUsed" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "bundleAccessEndsAt" TIMESTAMP(3),
  ADD COLUMN "sourceBundlePaymentId" TEXT;

ALTER TABLE "Payment" ADD CONSTRAINT "Payment_sourceBundlePaymentId_fkey"
  FOREIGN KEY ("sourceBundlePaymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_bundle_credits_check"
  CHECK ("bundleRepeatUsed" >= 0 AND "bundleRepeatUsed" <= "bundleRepeatCredits"
    AND "bundleNavigatorMonths" >= 0 AND "bundleRepeatCredits" >= 0);
CREATE INDEX "Payment_userId_productCode_status_bundleAccessEndsAt_idx"
  ON "Payment"("userId", "productCode", "status", "bundleAccessEndsAt");

-- Existing payment quotes retain their original amount/currency and composition.
INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
 ('report_price_amount', '500'::jsonb, NOW()),
 ('report_price_currency', '"eur"'::jsonb, NOW())
ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value", "updatedAt" = EXCLUDED."updatedAt";

INSERT INTO "AppSetting" ("key", "value", "updatedAt") VALUES
 ('starter_bundle', '{"enabled":true,"nameRu":"Пакет ORKEN","nameEn":"ORKEN bundle","amountEur":1200,"amountRub":100000,"navigatorMonths":3,"repeatDiagnostics":1}'::jsonb, NOW())
ON CONFLICT ("key") DO NOTHING;
