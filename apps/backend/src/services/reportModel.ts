import { z } from "zod";
import { prisma } from "../lib/prisma.js";

export const CLASSIC_DIAGNOSTIC_MODEL_SETTING = "report_classic_model";
export const GPT_6_LUNA = "gpt-6-luna";
export const MINIMAX_M3 = "MiniMax-M3";
const classicDiagnosticModels = [GPT_6_LUNA, MINIMAX_M3] as const;
export type ClassicDiagnosticModel = typeof classicDiagnosticModels[number];

export const classicDiagnosticModelSettingSchema = z.strictObject({
  model: z.enum(classicDiagnosticModels),
  activeFrom: z.iso.datetime()
}).nullable();

export function assertClassicDiagnosticResponseModel(requested: string, actual: string | undefined) {
  if (requested === GPT_6_LUNA && actual !== GPT_6_LUNA && !/^gpt-6-luna-\d{4}-\d{2}-\d{2}$/.test(actual ?? "")) {
    throw new Error("The gateway did not return the requested GPT-6 Luna model");
  }
  if (requested === MINIMAX_M3 && actual !== MINIMAX_M3) {
    throw new Error("The gateway did not return the requested MiniMax-M3 model");
  }
}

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
