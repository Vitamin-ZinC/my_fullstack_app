export const REPORT_FORMAT_SETTING = "report_format_mode";
export const CAREER_PREVIEW_KEY = "orken_career_report_preview";
export const ALMA_JOB_PILOT_SETTING = "report_alma_job_referral_code";
export const ALMA_JOB_REPORT_VERSION = 3;
export const PREMIUM_ROADMAP_VERSION = 4;
export const PREMIUM_SYNTHESIS_REVISION = 6;
export const CAREER_PHOTO_CUES = ["art_materials", "musical_instrument", "recording_equipment", "presentation_materials", "workbench_tools", "sports_equipment"] as const;
export const REPORT_FORMAT_MODES = ["classic", "preview", "career", "premium"] as const;
export type ReportFormatMode = (typeof REPORT_FORMAT_MODES)[number];
export type CareerRoadmapVersion = typeof ALMA_JOB_REPORT_VERSION | typeof PREMIUM_ROADMAP_VERSION;
export type ReportFormatVersion = 1 | 2 | CareerRoadmapVersion;

export function isCareerRoadmapVersion(version: unknown): version is CareerRoadmapVersion {
  return version === ALMA_JOB_REPORT_VERSION || version === PREMIUM_ROADMAP_VERSION;
}

export function normalizePilotReferralCode(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const code = value.trim();
  return /^[a-z0-9._-]{1,120}$/i.test(code) && /[a-z0-9]/i.test(code) ? code.toUpperCase() : undefined;
}

export type AlmaJobReport = {
  formatVersion: CareerRoadmapVersion;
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
    careerCues?: Array<(typeof CAREER_PHOTO_CUES)[number]>;
  };
  roles: Array<{ roleId: string; title: string; quote: string | null; why: string; firstCheck: string }>;
  roleDetails?: Array<{ roleId: string; typicalTask: string; gap: string; tradeoff?: string; checkOutcome: string }>;
  plan?: { roleId: string; deliverable: string };
  risks: Array<{ risk: string; consequence: string; response: string }>;
  weeks: Array<{ actions: Array<{ task: string; minutes: number }>; reason: string; outcome: string }>;
  career_action: string;
  final_insight: string;
};

export type ClassicCareerSections = Pick<AlmaJobReport, "risks" | "weeks"> & {
  roles: Array<Omit<AlmaJobReport["roles"][number], "quote">>;
  roleDetails: NonNullable<AlmaJobReport["roleDetails"]>;
  plan: NonNullable<AlmaJobReport["plan"]>;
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
