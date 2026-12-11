export const REPORT_FORMAT_SETTING = "report_format_mode";
export const CAREER_PREVIEW_KEY = "orken_career_report_preview";
export const ALMA_JOB_PILOT_SETTING = "report_alma_job_referral_code";
export const ALMA_JOB_REPORT_VERSION = 3;
export const REPORT_FORMAT_MODES = ["classic", "preview", "career"] as const;
export type ReportFormatMode = (typeof REPORT_FORMAT_MODES)[number];
export type ReportFormatVersion = 1 | 2 | typeof ALMA_JOB_REPORT_VERSION;

export function normalizePilotReferralCode(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const code = value.trim();
  return /^[a-z0-9._-]{1,120}$/i.test(code) && /[a-z0-9]/i.test(code) ? code.toUpperCase() : undefined;
}

export type AlmaJobReport = {
  formatVersion: typeof ALMA_JOB_REPORT_VERSION;
  promptRevision: number;
  occupationLocale: "ru" | "en";
  profession: string;
  summary: string;
  ikigai: { interests: string; capabilities: string; value: string; income: string; intersection: string };
  recording?: { speechRateWpm?: number; medianPauseMs?: number; pitchRangeSemitones?: number; loudnessRangeDb?: number };
  portrait?: {
    framing: "head_and_shoulders" | "tight" | "distant" | null;
    lighting: "even" | "shadow" | "backlit" | null;
    visibility: "clear" | "partly_obscured" | null;
  };
  roles: Array<{ roleId: string; title: string; quote: string | null; why: string; firstCheck: string }>;
  roleDetails?: Array<{ roleId: string; typicalTask: string; gap: string; tradeoff?: string; checkOutcome: string }>;
  plan?: { roleId: string; deliverable: string };
  risks: Array<{ risk: string; consequence: string; response: string }>;
  weeks: Array<{ actions: Array<{ task: string; minutes: number }>; reason: string; outcome: string }>;
  career_action: string;
  final_insight: string;
};

export type CareerReport = {
  formatVersion: 2;
  promptRevision: number;
  goal: string;
  rationale: string;
  artifact: string;
  recommendedRoleId: string;
  marketRoles: Array<{
    roleId: string;
    title: string;
    searchTerms: string[];
    sourceUrl: string;
    why: string;
    sampleDay: string;
    skillsToCheck: string[];
    experiment: string;
  }>;
  hypotheses: Array<{ title: string; baseRoleId: string; opportunity: string; experiment: string; successCheck: string }>;
  risks: Array<{ signal: string; impact: string; action: string; check: string }>;
  metrics: Array<{ label: string; unit: string; day7: number; day14: number; day30: number }>;
  weeks: Array<{ goal: string; whyNow: string; actions: Array<{ task: string; minutes: number }>; deliverable: string; doneWhen: string }>;
  minimumAction: string;
  nextReview: string;
};
