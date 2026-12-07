import type { ReportActionSection, ReportSectionAction, RoleFit, UiLocale } from "@levelup/contracts";
import { z } from "zod";
import { marketOccupationChoices, resolveMarketOccupation } from "./careerReport.js";

export const diagnosticActionKeys = ["summary", "voice", "face"] as const;
export const directionActionKeys = ["ikigai", "roles", "risks", "plan", "review"] as const;
const schema = z.object({
  risk: z.string().trim().min(6).max(280),
  action: z.string().trim().min(6).max(280),
  goal: z.string().trim().min(6).max(280)
});

export function readSectionActions(value: unknown): Partial<Record<ReportActionSection, ReportSectionAction>> {
  if (!value || typeof value !== "object") return {};
  const source = value as Record<string, unknown>;
  return Object.fromEntries([...diagnosticActionKeys, ...directionActionKeys].flatMap(key => {
    const parsed = schema.safeParse(source[key]);
    if (!parsed.success || Object.values(parsed.data).some(text => /[%％]|https?:\/\/|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text))) return [];
    return [[key, parsed.data]];
  }));
}

export function withSectionActionSchema<T extends { required: readonly string[]; properties: object }>(base: T, keys: readonly ReportActionSection[]) {
  return {
    ...base,
    required: [...base.required, "section_actions"],
    properties: {
      ...base.properties,
      section_actions: {
        type: "object", additionalProperties: false, required: keys,
        properties: Object.fromEntries(keys.map(key => [key, {
          type: "object", additionalProperties: false, required: ["risk", "action", "goal"],
          properties: { risk: { type: "string" }, action: { type: "string" }, goal: { type: "string" } }
        }]))
      }
    }
  };
}

export const sectionActionInstruction = [
  "In addition to the segment fields above, fill section_actions for the sections requested by the JSON Schema.",
  "For each section add exactly one succinct risk, action, and goal: a practical risk if the person skips the action, a concrete action with a check, and the intended result.",
  "Link each action to the content and avoid repeating other sections. State the goal as something to work towards, never a guaranteed gain.",
  "No percentages, new measurements, invented risks about personality, image-derived abilities, or claims of demand. If photo or speech is missing or weak, suggest an experiment without claiming an observation."
].join("\n");

export function marketRoleInstruction(excluded: string[] = []) {
  return [
    "For top_roles, return only established occupations selected from the catalog below. Set name to the exact catalog ID; the server will fill its localized title.",
    "The catalog rule overrides prior name/future-role instructions for this segment. Do not invent role titles. Use role-specific evidence from the transcript or explicit self-report, not aptitude inferred from voice or photo.",
    excluded.length ? "Exclude these already selected catalog IDs: " + excluded.join(", ") : "",
    JSON.stringify(marketOccupationChoices())
  ].filter(Boolean).join("\n");
}

export function verifyClassicMarketRoles(roles: RoleFit[], locale: UiLocale, excluded: RoleFit[] = []): RoleFit[] {
  const seen = new Set(excluded.map(role => role.sourceUrl));
  return roles.flatMap(role => {
    const occupation = resolveMarketOccupation(role.name, locale);
    if (!occupation || seen.has(occupation.sourceUrl)) return [];
    seen.add(occupation.sourceUrl);
    return [{ ...role, ...occupation }];
  });
}

export function completeClassicMarketRoles(verified: RoleFit[], locale: UiLocale): RoleFit[] {
  const en = locale === "en";
  const additional = marketOccupationChoices().map(({ id }): RoleFit => ({
    name: id, match: 0,
    why: en ? "Additional option to explore; there isn't enough evidence to assess personal fit." : "Дополнительная роль для изучения: данных недостаточно, чтобы оценить личное соответствие.",
    voiceEvidence: "", faceEvidence: "", strengths: "",
    risks: en ? "The title alone does not tell you what the work is like." : "Название само по себе не показывает, из чего состоит работа."
  }));
  return [...verified, ...verifyClassicMarketRoles(additional, locale, verified)].slice(0, 5);
}
