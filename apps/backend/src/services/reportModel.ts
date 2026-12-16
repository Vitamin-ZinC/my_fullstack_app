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

export function resolveClassicDiagnosticResponseModel(requested: string, actual: string | undefined): ClassicDiagnosticModel | undefined {
  if (requested !== GPT_6_LUNA && requested !== MINIMAX_M3) return undefined;
  if (actual === MINIMAX_M3) return MINIMAX_M3;
  if (actual === GPT_6_LUNA || /^gpt-6-luna-\d{4}-\d{2}-\d{2}$/.test(actual ?? "")) return GPT_6_LUNA;
  throw new ClassicDiagnosticModelMismatch();
}

class ClassicDiagnosticModelMismatch extends Error {
  constructor() {
    super("The gateway did not return an approved classic diagnostic model");
  }
}

export async function withClassicDiagnosticFallback<T>(
  model: ClassicDiagnosticModel | undefined,
  complete: (requested: ClassicDiagnosticModel | undefined) => Promise<T>
) {
  try {
    return await complete(model);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // A timed-out async poll can still have an active upstream job. Shared gateway
    // limits also apply to the backup and should not start a second request.
    const maySwitch = !/\b(?:TPM|RPM) limit exceeded\b|async completion .* timed out after \d+ms|gateway refused/i.test(message)
      && (error instanceof ClassicDiagnosticModelMismatch
        || /\b(?:429|502|503|504)\b|provider_unavailable|provider request failed|model (?:not found|unavailable)|returned invalid report JSON after repair/i.test(message));
    if (!model || !maySwitch) throw error;
    return complete(model === MINIMAX_M3 ? GPT_6_LUNA : MINIMAX_M3);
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
