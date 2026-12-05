import type { MonthKey, RiskStatus, SchoolRecord } from "@/lib/types";
import { parseDeclaredGrades, parseDeclaredSubjects } from "./ingest";

/**
 * Compact, lossless tuple encoding for the seed file (~5× smaller than objects).
 * Derived convenience fields (declared grades/subjects, mismatch flag, id) are
 * rebuilt on decode by the same functions used during ingestion.
 */
export type RecordTuple = [
  string, string, string, string, string, string, // month, timestamp, code, name, district, block
  0 | 1, 0 | 1, string, string, // conducted, evidence, classesRaw, subjectRaw
  number, number, number, number, number, number, number, number, number, // e6 a6s a6m e7 a7s a7m e8 a8s a8m
  number, number, number, RiskStatus, // supplied totals, rate, risk
  number, number, // file index, row
];

export interface EncodedRecords {
  files: string[];
  rows: RecordTuple[];
}

export function encodeRecords(records: SchoolRecord[]): EncodedRecords {
  const files: string[] = [];
  const rows = records.map((r): RecordTuple => {
    let fi = files.indexOf(r.source.file);
    if (fi < 0) fi = files.push(r.source.file) - 1;
    return [
      r.month, r.timestamp, r.schoolCode, r.schoolName, r.district, r.block,
      r.pblConducted ? 1 : 0, r.evidenceSubmitted ? 1 : 0, r.classesRaw, r.subjectRaw,
      r.enrollment[6], r.attendance[6].science, r.attendance[6].math,
      r.enrollment[7], r.attendance[7].science, r.attendance[7].math,
      r.enrollment[8], r.attendance[8].science, r.attendance[8].math,
      r.supplied.totalEnrollment, r.supplied.totalAttendance, r.supplied.attendanceRate, r.supplied.riskStatus,
      fi, r.source.row,
    ];
  });
  return { files, rows };
}

export function decodeRecords(enc: EncodedRecords): SchoolRecord[] {
  return enc.rows.map((t) => {
    const [month, timestamp, schoolCode, schoolName, district, block, c, e, classesRaw, subjectRaw,
      e6, a6s, a6m, e7, a7s, a7m, e8, a8s, a8m, te, ta, rate, risk, fi, row] = t;
    const declaredGrades = parseDeclaredGrades(classesRaw);
    const declaredSubjects = parseDeclaredSubjects(subjectRaw);
    const attendance = { 6: { science: a6s, math: a6m }, 7: { science: a7s, math: a7m }, 8: { science: a8s, math: a8m } };
    let mismatch = false;
    if (c === 1) {
      for (const g of [6, 7, 8] as const)
        for (const s of ["science", "math"] as const)
          if (attendance[g][s] > 0 && (!declaredGrades.includes(g) || !declaredSubjects.includes(s))) mismatch = true;
    }
    return {
      id: `${month}:${schoolCode}`,
      month: month as MonthKey,
      timestamp,
      schoolCode,
      schoolName,
      district,
      block,
      pblConducted: c === 1,
      evidenceSubmitted: e === 1,
      classesRaw,
      subjectRaw,
      declaredGrades,
      declaredSubjects,
      enrollment: { 6: e6, 7: e7, 8: e8 },
      attendance,
      supplied: { totalEnrollment: te, totalAttendance: ta, attendanceRate: rate, riskStatus: risk },
      declarationMismatch: mismatch,
      source: { file: enc.files[fi], row },
    };
  });
}
