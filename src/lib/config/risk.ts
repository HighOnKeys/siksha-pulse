import type { IndicatorKey, PriorityLevel, RiskStatus, RiskStatusOrNoData } from "@/lib/types";

/**
 * Central risk configuration — the ONLY place thresholds live.
 * Thresholds are inclusive lower bounds expressed as fractions (0.75 = 75%).
 * Source: assignment brief "Suggested thresholds".
 */
export const RISK_THRESHOLDS = {
  onTrack: 0.75,
  behind: 0.6,
  atRisk: 0.35,
} as const;

export const TARGET = RISK_THRESHOLDS.onTrack;

/**
 * A class enrollment above this multiple of the program-wide median for that class
 * is flagged as an enrollment outlier (data-quality warning; values are kept as reported).
 * Supplied data: medians ≈ 44–49 per class; four schools report 4,100–4,600.
 */
export const ENROLLMENT_OUTLIER_FACTOR = 20;

/** Geographies with fewer schools than this are flagged as small samples. */
export const SMALL_SAMPLE_SCHOOLS = 10;

export const RISK_ORDER: Record<RiskStatusOrNoData, number> = {
  "On Track": 0,
  Behind: 1,
  "At Risk": 2,
  Critical: 3,
  "No Data": -1,
};

export const RISK_BANDS: Record<RiskStatus, string> = {
  "On Track": "≥ 75%",
  Behind: "60% to < 75%",
  "At Risk": "35% to < 60%",
  Critical: "< 35%",
};

export const STATUS_PRIORITY: Record<RiskStatus, PriorityLevel> = {
  Critical: "P1",
  "At Risk": "P2",
  Behind: "P3",
  "On Track": "P4",
};

export const INDICATORS: Record<
  IndicatorKey,
  { label: string; definition: string; numerator: string; denominator: string }
> = {
  participation: {
    label: "Participation",
    definition: "Share of schools that conducted a PBL project in the month.",
    numerator: "schools answering Yes to “Was the PBL project conducted”",
    denominator: "all responding schools in scope",
  },
  evidence: {
    label: "Evidence submission",
    definition: "Share of PBL-conducting schools that submitted evidence.",
    numerator: "schools that conducted PBL AND submitted evidence",
    denominator: "schools that conducted PBL",
  },
  attendance: {
    label: "Attendance",
    definition:
      "Average PBL session attendance as a share of enrolled seat-sessions (each enrolled student × each subject session in scope).",
    numerator: "Σ average attendance across Science and Math sessions in scope",
    denominator: "Σ enrollment × number of subject sessions in scope (2 when unfiltered)",
  },
};

/** Suggested follow-ups by indicator and status. Deterministic, editable here. */
export const FOLLOW_UPS: Record<IndicatorKey, Record<RiskStatus, string>> = {
  participation: {
    Critical: "Escalate to district coordinator; schedule school visits to non-implementing schools within two weeks.",
    "At Risk": "Run a block-level implementation clinic and confirm PBL calendars with headteachers.",
    Behind: "Share implementation reminders and peer examples with non-implementing schools.",
    "On Track": "Maintain cadence; document practices from consistently implementing schools.",
  },
  evidence: {
    Critical: "Hold an evidence-submission walkthrough with block coordinators; verify the submission channel works.",
    "At Risk": "Send targeted reminders to schools that conducted PBL without evidence; simplify the upload checklist.",
    Behind: "Follow up with schools missing evidence before the monthly review.",
    "On Track": "Spot-check evidence quality rather than volume.",
  },
  attendance: {
    Critical: "Investigate session scheduling and student turnout with school leaders; check data entry for zero-attendance schools.",
    "At Risk": "Review PBL session timing against the school timetable; engage teachers on student mobilisation.",
    Behind: "Track attendance weekly in affected schools and share block comparisons.",
    "On Track": "Maintain; use as a reference block for peer learning.",
  },
};
