CREATE TYPE "PremiumReportStatus" AS ENUM ('PENDING', 'PROCESSING', 'FAILED', 'DONE');

ALTER TABLE "Analysis"
ADD COLUMN "premiumReportStatus" "PremiumReportStatus",
ADD COLUMN "premiumReportRevision" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "Analysis_premiumReportStatus_status_updatedAt_idx"
ON "Analysis"("premiumReportStatus", "status", "updatedAt");
