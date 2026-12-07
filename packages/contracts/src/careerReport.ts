export const REPORT_FORMAT_SETTING = "report_format_mode";
export const CAREER_PREVIEW_KEY = "orken_career_report_preview";
export const REPORT_FORMAT_MODES = ["classic", "preview", "career"] as const;
export type ReportFormatMode = (typeof REPORT_FORMAT_MODES)[number];
export type ReportFormatVersion = 1 | 2;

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
