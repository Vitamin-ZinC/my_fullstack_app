import { ALMA_JOB_PILOT_SETTING, ALMA_JOB_REPORT_VERSION, normalizePilotReferralCode, PREMIUM_ROADMAP_VERSION, REPORT_FORMAT_SETTING, type ReportFormatVersion } from "@levelup/contracts";
import { prisma } from "../lib/prisma.js";
import { verifyAdminSessionToken } from "../lib/auth.js";
import { env } from "../env.js";

export function selectReportFormat(mode: unknown, isAdmin: boolean): ReportFormatVersion {
  if (mode === "premium") return PREMIUM_ROADMAP_VERSION;
  return mode === "career" || (mode === "preview" && isAdmin) ? 2 : 1;
}

export async function resolveNewReportFormat(adminSession: string | string[] | undefined, entry?: {
  referralCode?: string;
  preview?: "alma-job";
}): Promise<ReportFormatVersion> {
  if (entry?.preview === "alma-job" && typeof adminSession === "string" && await verifyAdminSessionToken(adminSession)) {
    return ALMA_JOB_REPORT_VERSION;
  }
  const referralCode = normalizePilotReferralCode(entry?.referralCode);
  if (env.ALMA_JOB_PUBLIC_PILOT_ENABLED && referralCode) {
    const pilot = await prisma.appSetting.findUnique({ where: { key: ALMA_JOB_PILOT_SETTING }, select: { value: true } });
    if (normalizePilotReferralCode(pilot?.value) === referralCode) return ALMA_JOB_REPORT_VERSION;
  }
  const setting = await prisma.appSetting.findUnique({ where: { key: REPORT_FORMAT_SETTING }, select: { value: true } });
  return selectReportFormat(setting?.value, setting?.value === "preview" && typeof adminSession === "string" && await verifyAdminSessionToken(adminSession));
}
