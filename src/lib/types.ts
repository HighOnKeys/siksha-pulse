/**
 * SikshaPulse domain model.
 *
 * All data in this application is SYNTHETIC assessment data supplied in the
 * Mantra4Change candidate package. None of the school codes, district/block
 * labels, donors, budgets or media records refer to real entities.
 */

export type MonthKey = "2025-07" | "2025-08" | "2025-09" | (string & {});
export type Grade = 6 | 7 | 8;
export type Subject = "science" | "math";
export const GRADES: readonly Grade[] = [6, 7, 8] as const;
export const SUBJECTS: readonly Subject[] = ["science", "math"] as const;

export type RiskStatus = "On Track" | "Behind" | "At Risk" | "Critical";
export type RiskStatusOrNoData = RiskStatus | "No Data";
export type IndicatorKey = "participation" | "evidence" | "attendance";
export type PriorityLevel = "P1" | "P2" | "P3" | "P4";

/** Where a normalized value came from — kept for auditability. */
export interface SourceRef {
  file: string;
  /** 1-based data row number within the CSV (header excluded). */
  row: number;
}

/** One school's monthly survey response, normalized. */
export interface SchoolRecord {
  /** Stable identifier: `${month}:${schoolCode}`. */
  id: string;
  month: MonthKey;
  timestamp: string;
  schoolCode: string;
  schoolName: string;
  district: string;
  /** Full block label as supplied, e.g. "District A - Block 001" (unique across districts). */
  block: string;
  pblConducted: boolean;
  /** Raw answer. Only meaningful when pblConducted is true (verified in audit: never Yes when not conducted). */
  evidenceSubmitted: boolean;
  classesRaw: string;
  subjectRaw: string;
  /** Grades the respondent declared PBL was conducted in (empty if not conducted). */
  declaredGrades: Grade[];
  /** Subjects the respondent declared they teach (empty if "Not applicable"). */
  declaredSubjects: Subject[];
  enrollment: Record<Grade, number>;
  /** Average attendance per grade × subject PBL session. */
  attendance: Record<Grade, Record<Subject, number>>;
  /** Derived fields exactly as supplied in the CSV (kept for reconciliation). */
  supplied: {
    totalEnrollment: number;
    totalAttendance: number;
    attendanceRate: number;
    riskStatus: RiskStatus;
  };
  /** Session attendance recorded for a grade/subject the school did not declare. */
  declarationMismatch: boolean;
  source: SourceRef;
}

export interface ProgramFilters {
  month: MonthKey;
  district?: string;
  block?: string;
  grade?: Grade;
  subject?: Subject;
}

/** A rate with its numerator and denominator so every number is traceable. */
export interface RateMetric {
  numerator: number;
  denominator: number;
  /** null when the denominator is 0 — never silently treated as 0. */
  value: number | null;
}

export interface ProgramMetrics {
  month: MonthKey;
  totalSchools: number;
  participatingSchools: number;
  participation: RateMetric;
  evidenceSchools: number;
  evidence: RateMetric;
  /** Enrollment within the grade scope. */
  totalEnrollment: number;
  /** Attendance summed across the grade × subject sessions in scope. */
  totalAttendance: number;
  /** Seat-sessions in scope: Σ enrollment(grade) × number of subjects in scope. */
  attendanceSeatSessions: number;
  attendance: RateMetric;
  /** Attendance rate among schools that conducted PBL (secondary diagnostic). */
  attendanceAmongConducting: RateMetric;
  /**
   * School-level status on the attendance band, computed for the active grade/subject scope.
   * Unfiltered this equals the supplied school risk status. "No Data" = no enrollment in scope.
   */
  schoolRiskDistribution: Record<RiskStatusOrNoData, number>;
  scope: { grades: Grade[]; subjects: Subject[] };
}

export interface IndicatorAssessment {
  indicator: IndicatorKey;
  label: string;
  value: number | null;
  numerator: number;
  denominator: number;
  target: number;
  status: RiskStatusOrNoData;
  /** Percentage points below the On Track target (0 if at/above target). */
  gapToTarget: number | null;
  band: string;
  explanation: string;
  followUp: string;
}

export interface RiskAssessment {
  overallStatus: RiskStatusOrNoData;
  indicators: IndicatorAssessment[];
  /** Sum of percentage-point gaps to target across indicators. */
  gapScore: number;
  priority: PriorityLevel;
  explanation: string;
  smallSample: boolean;
}

export interface MetricChange {
  current: number | null;
  previous: number | null;
  /** For rates: percentage-point change (×100). For counts: absolute change. */
  absoluteChange: number | null;
  /** Relative change in percent: (current − previous) / previous × 100. */
  relativeChange: number | null;
  kind: "rate" | "count";
}

export interface MonthlyComparison {
  month: MonthKey;
  previousMonth: MonthKey | null;
  participation: MetricChange;
  evidence: MetricChange;
  attendance: MetricChange;
  participatingSchools: MetricChange;
  totalAttendance: MetricChange;
}

export interface GeographyMetrics {
  key: string;
  name: string;
  level: "district" | "block";
  district: string;
  metrics: ProgramMetrics;
  previous: ProgramMetrics | null;
  comparison: MonthlyComparison;
  risk: RiskAssessment;
  blockCount?: number;
}
export type DistrictMetrics = GeographyMetrics & { level: "district" };
export type BlockMetrics = GeographyMetrics & { level: "block" };

export interface GradeMetrics {
  grade: Grade;
  enrollment: number;
  attendance: number;
  seatSessions: number;
  attendanceRate: number | null;
  status: RiskStatusOrNoData;
  /** Share of PBL-conducting schools that declared this grade. */
  declaredCoverage: RateMetric;
}

export interface SubjectMetrics {
  subject: Subject;
  enrollment: number;
  attendance: number;
  seatSessions: number;
  attendanceRate: number | null;
  status: RiskStatusOrNoData;
  declaredCoverage: RateMetric;
}

export interface ProgramInsight {
  id: string;
  kind: "achievement" | "change" | "gap" | "risk" | "data-quality";
  severity: "positive" | "neutral" | "warning" | "critical";
  title: string;
  detail: string;
  metric?: string;
  value?: string;
}

export interface RecommendedAction {
  id: string;
  title: string;
  target: string;
  targetLevel: "district" | "block" | "grade" | "subject" | "program" | "grant";
  reason: string;
  supportingMetric: string;
  priority: PriorityLevel;
  /** Proposed — application-generated, not a real commitment. */
  proposedOwner: string;
  proposedDueDate: string;
  proposedStatus: "Proposed";
}

/* ------------------------------ Grants ------------------------------ */

export interface GrantProfile {
  grantId: string;
  donor: string;
  grantName: string;
  periodStart: string;
  periodEnd: string;
  coveredDistricts: string[];
}

export interface GrantBudgetLine {
  budgetLine: string;
  approved: number;
  monthlyUtilized: number;
  cumulativeUtilized: number;
  suppliedRate: number;
  computedRate: number | null;
  /** Previous month's cumulative + this month's monthly (null in first month). */
  expectedCumulative: number | null;
  chainConsistent: boolean;
  financeNote: string;
  source: SourceRef;
}

export interface GrantFinance {
  grantId: string;
  month: MonthKey;
  /** Taken once per grant: Σ approved across distinct budget lines (not across months). */
  approvedBudget: number;
  monthlyUtilized: number;
  cumulativeUtilized: number;
  cumulativeUtilizationRate: number | null;
  lines: GrantBudgetLine[];
  warnings: string[];
}

export interface GrantMilestone {
  name: string;
  status: string;
  owner: string;
}

export interface GrantPerformance {
  grantId: string;
  month: MonthKey;
  periodEndDate: string;
  reportDueDate: string;
  reportStatus: string;
  coveredDistricts: string[];
  sampledSchoolRecords: number;
  schoolsCompletedPbl: number;
  pblCompletionRate: number;
  schoolsWithEvidence: number;
  /** As supplied: schools with evidence ÷ ALL sampled records. */
  evidenceSubmissionRate: number;
  totalEnrollment: number;
  totalAttendance: number;
  attendanceRate: number;
  riskStatus: string;
  milestoneSummary: string;
  milestones: GrantMilestone[];
  draftReportText: string;
  source: SourceRef;
}

export interface EvidenceAsset {
  recordId: string;
  recordType: string;
  grantId: string;
  donor: string;
  month: MonthKey;
  district: string;
  title: string;
  description: string;
  fileName: string;
  /** Exactly as supplied in the evidence index. */
  relativePath: string;
  /** Public URL the app serves the asset from. */
  publicUrl: string;
  usageNote: string;
  source: SourceRef;
}

export interface ReconciliationRow {
  metric: string;
  supplied: string;
  recomputed: string;
  matches: boolean;
  note?: string;
}

/* --------------------------- Reports / AI --------------------------- */

export interface ReportSourceFact {
  id: string;
  category: "profile" | "finance" | "performance" | "milestone" | "risk" | "evidence" | "program" | "comparison";
  label: string;
  value: string | number | null;
  display: string;
  source: string;
  calculation: string;
}

export interface NarrativeParagraph {
  text: string;
  factIds: string[];
}

export interface NarrativeSection {
  key: string;
  heading: string;
  paragraphs: NarrativeParagraph[];
}

export interface NarrativeValidation {
  passed: boolean;
  issues: string[];
  attempts: number;
}

export interface GenerationMeta {
  mode: "llm" | "deterministic";
  provider: string;
  model?: string;
  fallbackReason?: string;
  validation: NarrativeValidation;
  generatedAt: string;
}

export interface GeneratedReport {
  kind: "grant" | "review";
  title: string;
  subtitle: string;
  facts: ReportSourceFact[];
  sections: NarrativeSection[];
  evidence: EvidenceAsset[];
  meta: GenerationMeta;
}

export interface DataValidationReport {
  generatedAt: string;
  files: {
    file: string;
    rowsRead: number;
    rowsImported: number;
    rowsRejected: number;
    errors: { row: number; message: string }[];
  }[];
  recordsImported: number;
  recordsRejected: number;
  missingFields: { field: string; count: number }[];
  duplicateRecords: number;
  distinctSchools: number;
  districts: number;
  blocks: number;
  months: MonthKey[];
  checks: { id: string; label: string; passed: boolean; detail: string }[];
}
