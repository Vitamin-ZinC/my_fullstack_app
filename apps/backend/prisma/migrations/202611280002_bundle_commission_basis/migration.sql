ALTER TABLE "Payment" ADD COLUMN "bundleBaseEurAmount" INTEGER;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_bundleBaseEurAmount_check"
  CHECK ("bundleBaseEurAmount" IS NULL OR "bundleBaseEurAmount" > 0);
-- Never guess a historic RUB order's EUR basis from today's mutable catalog.
UPDATE "Payment" SET "bundleBaseEurAmount" = "amount"
  WHERE "productCode" = 'STARTER' AND LOWER("currency") = 'eur' AND "amount" > 0;
