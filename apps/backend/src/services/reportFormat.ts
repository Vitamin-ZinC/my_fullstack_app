import { REPORT_FORMAT_SETTING, type ReportFormatVersion } from "@levelup/contracts";
import { prisma } from "../lib/prisma.js";
import { verifyAdminSessionToken } from "../lib/auth.js";

export function selectReportFormat(mode: unknown, isAdmin: boolean): ReportFormatVersion {
  return mode === "career" || (mode === "preview" && isAdmin) ? 2 : 1;
}

export async function resolveNewReportFormat(adminSession: string | string[] | undefined): Promise<ReportFormatVersion> {
  const setting = await prisma.appSetting.findUnique({ where: { key: REPORT_FORMAT_SETTING }, select: { value: true } });
  return selectReportFormat(setting?.value, setting?.value === "preview" && typeof adminSession === "string" && await verifyAdminSessionToken(adminSession));
}
