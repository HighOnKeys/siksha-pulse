import Papa from "papaparse";
import { z } from "zod";
import { EVIDENCE_COLUMNS, FINANCE_COLUMNS, PERFORMANCE_COLUMNS } from "./columns";
import type { EvidenceAsset, GrantMilestone, GrantPerformance, GrantProfile, MonthKey, SourceRef } from "@/lib/types";

export const EVIDENCE_PUBLIC_BASE = "/evidence/";

const int = z.string().trim().regex(/^\d+$/).transform(Number);
const dec = z.string().trim().regex(/^\d+(\.\d+)?$/).transform(Number);
const month = z.string().trim().regex(/^\d{4}-\d{2}$/);
const date = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = z.string().trim().min(1);

const FinanceRow = z.object({
  grant_id: text,
  donor: text,
  grant_name: text,
  period_start: date,
  period_end: date,
  covered_districts: text,
  reporting_month: month,
  budget_line: text,
  approved_budget_units: int,
  monthly_utilized_units: int,
  cumulative_utilized_units: int,
  cumulative_utilization_rate: dec,
  finance_note: z.string().trim(),
});
export type FinanceRow = z.infer<typeof FinanceRow> & { source: SourceRef };

const PerformanceRow = z.object({
  grant_id: text,
  donor: text,
  grant_name: text,
  reporting_month: month,
  period_end_date: date,
  report_due_date: date,
  report_status: text,
  covered_districts: text,
  sampled_school_records: int,
  schools_completed_pbl: int,
  pbl_completion_rate: dec,
  schools_with_evidence: int,
  evidence_submission_rate: dec,
  total_enrollment: int,
  total_attendance: int,
  attendance_rate: dec,
  risk_status: text,
  milestone_summary: z.string().trim(),
  draft_report_text: z.string().trim(),
});

const EvidenceRow = z.object({
  record_id: text,
  record_type: text,
  grant_id: text,
  donor: text,
  reporting_month: month,
  district: text,
  title: text,
  summary_or_caption: text,
  file_name: text,
  relative_path: z
    .string()
    .trim()
    .regex(/^[\w\-./]+$/, "unsafe path")
    .refine((p) => !p.includes(".."), "path traversal not allowed"),
  usage_note: text,
});

export interface GrantIngestError {
  file: string;
  row: number;
  message: string;
}

function parse<T extends z.ZodTypeAny>(
  csv: string,
  file: string,
  schema: T,
  columns: readonly string[],
  errors: GrantIngestError[],
): (z.infer<T> & { source: SourceRef })[] {
  const p = Papa.parse<Record<string, string>>(csv.replace(/^﻿/, ""), { header: true, skipEmptyLines: "greedy" });
  const missing = columns.filter((c) => !(p.meta.fields ?? []).includes(c));
  if (missing.length) {
    errors.push({ file, row: 0, message: `File rejected: missing column(s) ${missing.join(", ")}` });
    return [];
  }
  const out: (z.infer<T> & { source: SourceRef })[] = [];
  p.data.forEach((raw, i) => {
    const r = schema.safeParse(raw);
    if (!r.success) {
      errors.push({ file, row: i + 1, message: r.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ") });
      return;
    }
    out.push({ ...(r.data as object), source: { file, row: i + 1 } } as z.infer<T> & { source: SourceRef });
  });
  return out;
}

export const splitDistricts = (s: string) =>
  s
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean);

/** "Monthly review completed: Completed (Program Manager) | Evidence pack prepared: At Risk (M&E Lead)" */
export function parseMilestones(summary: string): GrantMilestone[] {
  if (!summary.trim()) return [];
  return summary.split("|").map((part) => {
    const m = part.trim().match(/^(.+?):\s*(.+?)\s*\((.+)\)\s*$/);
    if (!m) return { name: part.trim(), status: "Not specified", owner: "Not specified" };
    return { name: m[1].trim(), status: m[2].trim(), owner: m[3].trim() };
  });
}

export interface GrantDataset {
  profiles: GrantProfile[];
  finance: FinanceRow[];
  performance: GrantPerformance[];
  evidence: EvidenceAsset[];
  errors: GrantIngestError[];
}

export function ingestGrantFiles(input: { finance: string; performance: string; evidence: string }): GrantDataset {
  const errors: GrantIngestError[] = [];
  const finance = parse(input.finance, "01_Grant_Profile_and_Finance.csv", FinanceRow, FINANCE_COLUMNS, errors);
  const perfRows = parse(input.performance, "02_Grant_Performance_and_Report_Material.csv", PerformanceRow, PERFORMANCE_COLUMNS, errors);
  const evRows = parse(input.evidence, "03_Evidence_and_Media_Index.csv", EvidenceRow, EVIDENCE_COLUMNS, errors);

  const profiles = new Map<string, GrantProfile>();
  for (const r of finance) {
    const p: GrantProfile = {
      grantId: r.grant_id,
      donor: r.donor,
      grantName: r.grant_name,
      periodStart: r.period_start,
      periodEnd: r.period_end,
      coveredDistricts: splitDistricts(r.covered_districts),
    };
    const existing = profiles.get(r.grant_id);
    if (!existing) profiles.set(r.grant_id, p);
    else if (JSON.stringify(existing) !== JSON.stringify(p))
      errors.push({ file: r.source.file, row: r.source.row, message: `Grant profile fields for ${r.grant_id} differ from earlier rows` });
  }

  const performance: GrantPerformance[] = perfRows.map((r) => ({
    grantId: r.grant_id,
    month: r.reporting_month as MonthKey,
    periodEndDate: r.period_end_date,
    reportDueDate: r.report_due_date,
    reportStatus: r.report_status,
    coveredDistricts: splitDistricts(r.covered_districts),
    sampledSchoolRecords: r.sampled_school_records,
    schoolsCompletedPbl: r.schools_completed_pbl,
    pblCompletionRate: r.pbl_completion_rate,
    schoolsWithEvidence: r.schools_with_evidence,
    evidenceSubmissionRate: r.evidence_submission_rate,
    totalEnrollment: r.total_enrollment,
    totalAttendance: r.total_attendance,
    attendanceRate: r.attendance_rate,
    riskStatus: r.risk_status,
    milestoneSummary: r.milestone_summary,
    milestones: parseMilestones(r.milestone_summary),
    draftReportText: r.draft_report_text,
    source: r.source,
  }));

  const evidence: EvidenceAsset[] = evRows.map((r) => ({
    recordId: r.record_id,
    recordType: r.record_type,
    grantId: r.grant_id,
    donor: r.donor,
    month: r.reporting_month as MonthKey,
    district: r.district,
    title: r.title,
    description: r.summary_or_caption,
    fileName: r.file_name,
    relativePath: r.relative_path,
    publicUrl: EVIDENCE_PUBLIC_BASE + r.relative_path,
    usageNote: r.usage_note,
    source: r.source,
  }));
  for (const e of evidence) {
    if (!profiles.has(e.grantId)) errors.push({ file: e.source.file, row: e.source.row, message: `Evidence ${e.recordId} references unknown grant ${e.grantId}` });
  }

  return { profiles: [...profiles.values()], finance, performance, evidence, errors };
}
