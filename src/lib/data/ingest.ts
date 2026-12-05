import Papa from "papaparse";
import { z } from "zod";
import { PBL_COLUMNS } from "./columns";
import { classifyRisk } from "@/lib/metrics/risk";
import { findEnrollmentOutliers } from "@/lib/metrics/aggregate";
import { ENROLLMENT_OUTLIER_FACTOR } from "@/lib/config/risk";
import type { DataValidationReport, Grade, MonthKey, SchoolRecord, Subject } from "@/lib/types";

/* ----------------------------- Row schema ----------------------------- */

const yesNo = z.enum(["Yes", "No"]);
const count = z
  .string()
  .trim()
  .regex(/^\d+$/, "must be a non-negative integer")
  .transform((s) => Number(s));
const rate = z
  .string()
  .trim()
  .regex(/^\d+(\.\d+)?$/, "must be a decimal number")
  .transform((s) => Number(s))
  .refine((n) => n >= 0 && n <= 1.5, "rate out of range");

export const PblRowSchema = z.object({
  [PBL_COLUMNS.month]: z.string().trim().regex(/^\d{4}-\d{2}$/, "must be YYYY-MM"),
  [PBL_COLUMNS.timestamp]: z.string().trim().min(1),
  [PBL_COLUMNS.schoolName]: z.string().trim().min(1),
  [PBL_COLUMNS.schoolCode]: z.string().trim().min(1),
  [PBL_COLUMNS.district]: z.string().trim().min(1),
  [PBL_COLUMNS.block]: z.string().trim().min(1),
  [PBL_COLUMNS.conducted]: yesNo,
  [PBL_COLUMNS.evidence]: yesNo,
  [PBL_COLUMNS.classes]: z.string().trim().min(1),
  [PBL_COLUMNS.subject]: z.string().trim().min(1),
  [PBL_COLUMNS.enr6]: count,
  [PBL_COLUMNS.att6s]: count,
  [PBL_COLUMNS.att6m]: count,
  [PBL_COLUMNS.enr7]: count,
  [PBL_COLUMNS.att7s]: count,
  [PBL_COLUMNS.att7m]: count,
  [PBL_COLUMNS.enr8]: count,
  [PBL_COLUMNS.att8s]: count,
  [PBL_COLUMNS.att8m]: count,
  [PBL_COLUMNS.totalEnrollment]: count,
  [PBL_COLUMNS.totalAttendance]: count,
  [PBL_COLUMNS.attendanceRate]: rate,
  [PBL_COLUMNS.riskStatus]: z.enum(["On Track", "Behind", "At Risk", "Critical"]),
});

const SHORT_NAME: Record<string, string> = Object.fromEntries(
  Object.entries(PBL_COLUMNS).map(([k, v]) => [v, k]),
);

/* ------------------------- Categorical parsing ------------------------ */

export function parseDeclaredGrades(raw: string): Grade[] {
  if (/not conducted/i.test(raw)) return [];
  const found = raw.match(/[678]/g) ?? [];
  return [...new Set(found.map((d) => Number(d) as Grade))].sort();
}

export function parseDeclaredSubjects(raw: string): Subject[] {
  const s: Subject[] = [];
  if (/science/i.test(raw)) s.push("science");
  if (/math/i.test(raw)) s.push("math");
  return s;
}

/* ------------------------------ Parsing ------------------------------- */

export interface FileIngestResult {
  file: string;
  rowsRead: number;
  records: SchoolRecord[];
  errors: { row: number; message: string }[];
  missing: Record<string, number>;
}

export function parsePblCsv(text: string, file: string): FileIngestResult {
  const result: FileIngestResult = { file, rowsRead: 0, records: [], errors: [], missing: {} };
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
  });

  const headers = parsed.meta.fields ?? [];
  const missingCols = Object.values(PBL_COLUMNS).filter((c) => !headers.includes(c));
  if (missingCols.length > 0) {
    result.errors.push({
      row: 0,
      message: `File rejected: missing required column(s): ${missingCols.map((c) => SHORT_NAME[c]).join(", ")}`,
    });
    result.rowsRead = parsed.data.length;
    return result;
  }
  for (const e of parsed.errors) {
    result.errors.push({ row: (e.row ?? -1) + 1, message: `CSV parse error: ${e.message}` });
  }

  parsed.data.forEach((raw, i) => {
    const rowNo = i + 1;
    result.rowsRead++;
    // Missing values are counted and the row is rejected — never coerced to 0.
    const empties = Object.values(PBL_COLUMNS).filter((c) => (raw[c] ?? "").trim() === "");
    if (empties.length) {
      for (const c of empties) result.missing[SHORT_NAME[c]] = (result.missing[SHORT_NAME[c]] ?? 0) + 1;
      result.errors.push({ row: rowNo, message: `Missing value(s): ${empties.map((c) => SHORT_NAME[c]).join(", ")}` });
      return;
    }
    const check = PblRowSchema.safeParse(raw);
    if (!check.success) {
      const msg = check.error.issues
        .map((iss) => `${SHORT_NAME[String(iss.path[0])] ?? iss.path.join(".")}: ${iss.message}`)
        .join("; ");
      result.errors.push({ row: rowNo, message: msg });
      return;
    }
    const r = check.data;
    const C = PBL_COLUMNS;
    const declaredGrades = parseDeclaredGrades(r[C.classes]);
    const declaredSubjects = parseDeclaredSubjects(r[C.subject]);
    const attendance: SchoolRecord["attendance"] = {
      6: { science: r[C.att6s], math: r[C.att6m] },
      7: { science: r[C.att7s], math: r[C.att7m] },
      8: { science: r[C.att8s], math: r[C.att8m] },
    };
    let mismatch = false;
    if (r[C.conducted] === "Yes") {
      for (const g of [6, 7, 8] as Grade[]) {
        for (const s of ["science", "math"] as Subject[]) {
          if (attendance[g][s] > 0 && (!declaredGrades.includes(g) || !declaredSubjects.includes(s))) mismatch = true;
        }
      }
    }
    const month = r[C.month] as MonthKey;
    result.records.push({
      id: `${month}:${r[C.schoolCode]}`,
      month,
      timestamp: r[C.timestamp],
      schoolCode: r[C.schoolCode],
      schoolName: r[C.schoolName],
      district: r[C.district],
      block: r[C.block],
      pblConducted: r[C.conducted] === "Yes",
      evidenceSubmitted: r[C.evidence] === "Yes",
      classesRaw: r[C.classes],
      subjectRaw: r[C.subject],
      declaredGrades,
      declaredSubjects,
      enrollment: { 6: r[C.enr6], 7: r[C.enr7], 8: r[C.enr8] },
      attendance,
      supplied: {
        totalEnrollment: r[C.totalEnrollment],
        totalAttendance: r[C.totalAttendance],
        attendanceRate: r[C.attendanceRate],
        riskStatus: r[C.riskStatus],
      },
      declarationMismatch: mismatch,
      source: { file, row: rowNo },
    });
  });
  return result;
}

/* ----------------------- Combine + validate files ---------------------- */

export interface IngestOutput {
  records: SchoolRecord[];
  report: DataValidationReport;
}

export function ingestPblFiles(files: { name: string; text: string }[], now = new Date()): IngestOutput {
  const results = files.map((f) => parsePblCsv(f.text, f.name));
  const seen = new Set<string>();
  const records: SchoolRecord[] = [];
  let duplicates = 0;
  for (const res of results) {
    for (const rec of res.records) {
      if (seen.has(rec.id)) {
        duplicates++;
        res.errors.push({ row: rec.source.row, message: `Duplicate record for ${rec.schoolCode} in ${rec.month} — kept first occurrence` });
        continue;
      }
      seen.add(rec.id);
      records.push(rec);
    }
  }
  records.sort((a, b) => a.month.localeCompare(b.month) || a.source.row - b.source.row);

  const missing: Record<string, number> = {};
  for (const r of results) for (const [k, v] of Object.entries(r.missing)) missing[k] = (missing[k] ?? 0) + v;

  const report: DataValidationReport = {
    generatedAt: now.toISOString(),
    files: results.map((r) => {
      const imported = records.filter((x) => x.source.file === r.file).length;
      return {
        file: r.file,
        rowsRead: r.rowsRead,
        rowsImported: imported,
        rowsRejected: r.rowsRead - imported,
        errors: r.errors.slice(0, 50),
      };
    }),
    recordsImported: records.length,
    recordsRejected: results.reduce((s, r) => s + r.rowsRead, 0) - records.length,
    missingFields: Object.entries(missing).map(([field, c]) => ({ field, count: c })),
    duplicateRecords: duplicates,
    distinctSchools: new Set(records.map((r) => r.schoolCode)).size,
    districts: new Set(records.map((r) => r.district)).size,
    blocks: new Set(records.map((r) => r.block)).size,
    months: [...new Set(records.map((r) => r.month))].sort(),
    checks: runConsistencyChecks(records),
  };
  return { records, report };
}

/** Cross-checks the supplied derived columns and survey logic against raw values. */
export function runConsistencyChecks(records: SchoolRecord[]): DataValidationReport["checks"] {
  let enrMismatch = 0,
    attMismatch = 0,
    rateMismatch = 0,
    riskMismatch = 0,
    evidenceWithoutPbl = 0,
    attendanceWithoutPbl = 0,
    attOverEnr = 0,
    declMismatch = 0;
  const attrs = new Map<string, string>();
  let attrInconsistent = 0;
  for (const r of records) {
    const te = r.enrollment[6] + r.enrollment[7] + r.enrollment[8];
    let ta = 0;
    for (const g of [6, 7, 8] as Grade[]) {
      ta += r.attendance[g].science + r.attendance[g].math;
      if (r.attendance[g].science > r.enrollment[g] || r.attendance[g].math > r.enrollment[g]) attOverEnr++;
    }
    if (te !== r.supplied.totalEnrollment) enrMismatch++;
    if (ta !== r.supplied.totalAttendance) attMismatch++;
    const rate = te > 0 ? ta / (2 * te) : 0;
    if (Math.abs(rate - r.supplied.attendanceRate) > 0.00011) rateMismatch++;
    if (classifyRisk(r.supplied.attendanceRate) !== r.supplied.riskStatus) riskMismatch++;
    if (!r.pblConducted && r.evidenceSubmitted) evidenceWithoutPbl++;
    if (!r.pblConducted && ta > 0) attendanceWithoutPbl++;
    if (r.declarationMismatch) declMismatch++;
    const key = `${r.schoolName}|${r.district}|${r.block}|${te}`;
    const prev = attrs.get(r.schoolCode);
    if (prev !== undefined && prev !== key) attrInconsistent++;
    attrs.set(r.schoolCode, key);
  }
  const months = [...new Set(records.map((r) => r.month))];
  const perMonth = months.map((m) => new Set(records.filter((r) => r.month === m).map((r) => r.schoolCode)));
  const sameSet = perMonth.every((s) => s.size === perMonth[0].size && [...s].every((c) => perMonth[0].has(c)));
  const n = records.length;
  return [
    { id: "derived-enrollment", label: "Derived total enrollment = Σ class enrollment", passed: enrMismatch === 0, detail: `${enrMismatch} of ${n} rows differ` },
    { id: "derived-attendance", label: "Derived total attendance = Σ six session attendances", passed: attMismatch === 0, detail: `${attMismatch} of ${n} rows differ` },
    { id: "derived-rate", label: "Derived attendance rate = attendance ÷ (2 × enrollment)", passed: rateMismatch === 0, detail: `${rateMismatch} of ${n} rows differ beyond rounding (±0.0001)` },
    { id: "derived-risk", label: "Supplied school risk status matches threshold rules on attendance rate", passed: riskMismatch === 0, detail: `${riskMismatch} of ${n} rows differ` },
    { id: "evidence-logic", label: "Evidence is only reported for schools that conducted PBL", passed: evidenceWithoutPbl === 0, detail: `${evidenceWithoutPbl} rows report evidence without PBL` },
    { id: "attendance-logic", label: "Non-conducting schools report zero attendance", passed: attendanceWithoutPbl === 0, detail: `${attendanceWithoutPbl} rows report attendance without PBL` },
    { id: "attendance-bound", label: "Session attendance never exceeds class enrollment", passed: attOverEnr === 0, detail: `${attOverEnr} grade-rows exceed enrollment` },
    { id: "school-attributes", label: "School name, district, block and enrollment are stable across months", passed: attrInconsistent === 0, detail: `${attrInconsistent} inconsistencies` },
    { id: "school-set", label: "Same set of schools reported in every month", passed: sameSet, detail: `${perMonth.map((s) => s.size).join(" / ")} schools per month` },
    {
      id: "declaration-mismatch",
      label: "Declared classes/subjects match non-zero session attendance",
      passed: declMismatch === 0,
      detail: `${declMismatch} PBL-conducting rows record attendance in a grade/subject they did not declare. Attendance is used as reported; declarations are used only for coverage statistics.`,
    },
    (() => {
      const out = findEnrollmentOutliers(records);
      const bySchool = new Map<string, string>();
      for (const o of out) bySchool.set(`${o.schoolCode}/${o.grade}`, `${o.schoolCode} (${o.district}) Class ${o.grade}: ${o.enrollment} vs median ${o.median}`);
      return {
        id: "enrollment-outliers",
        label: `No class enrollment above ${ENROLLMENT_OUTLIER_FACTOR}× the program median for that class`,
        passed: out.length === 0,
        detail: out.length
          ? `${out.length} school-month rows (${bySchool.size} school-classes) exceed the limit: ${[...bySchool.values()].join("; ")}. Kept as reported (they reconcile with the supplied derived fields) but flagged wherever they affect a metric, with the attendance rate excluding them shown alongside.`
          : "No outliers.",
      };
    })(),
  ];
}
