import { z } from "zod";
import { prisma } from "../lib/prisma.js";

export const CLASSIC_DIAGNOSTIC_MODEL_SETTING = "report_classic_model";
export const GPT_6_LUNA = "gpt-6-luna";

export const classicDiagnosticModelSettingSchema = z.strictObject({
  model: z.literal(GPT_6_LUNA),
  activeFrom: z.iso.datetime()
}).nullable();

export function selectClassicDiagnosticModel(analysis: { reportFormatVersion: number; createdAt: Date }, setting: unknown) {
  const parsed = classicDiagnosticModelSettingSchema.safeParse(setting);
  if (analysis.reportFormatVersion !== 1 || !parsed.success || !parsed.data) return undefined;
  return analysis.createdAt.getTime() >= Date.parse(parsed.data.activeFrom) ? parsed.data.model : undefined;
}

export async function resolveClassicDiagnosticModel(analysis: { reportFormatVersion: number; createdAt: Date }) {
  if (analysis.reportFormatVersion !== 1) return undefined;
  const setting = await prisma.appSetting.findUnique({ where: { key: CLASSIC_DIAGNOSTIC_MODEL_SETTING }, select: { value: true } });
  return selectClassicDiagnosticModel(analysis, setting?.value);
}
