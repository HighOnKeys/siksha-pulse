import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { ingestPblFiles } from "@/lib/data/ingest";
import { ingestGrantFiles } from "@/lib/data/grants-ingest";
import type { SchoolRecord } from "@/lib/types";

const root = path.resolve(__dirname, "../..");

let cached: ReturnType<typeof build> | null = null;

function build() {
  const dir = path.join(root, "data/raw/pbl");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".csv"))
    .sort()
    .map((name) => ({ name, text: readFileSync(path.join(dir, name), "utf8") }));
  const { records, report } = ingestPblFiles(files);
  const g = path.join(root, "data/raw/grants");
  const grants = ingestGrantFiles({
    finance: readFileSync(path.join(g, "01_Grant_Profile_and_Finance.csv"), "utf8"),
    performance: readFileSync(path.join(g, "02_Grant_Performance_and_Report_Material.csv"), "utf8"),
    evidence: readFileSync(path.join(g, "03_Evidence_and_Media_Index.csv"), "utf8"),
  });
  const months = [...new Set(records.map((r) => r.month))].sort();
  const blocksByDistrict: Record<string, string[]> = {};
  for (const r of records) {
    blocksByDistrict[r.district] ??= [];
    if (!blocksByDistrict[r.district].includes(r.block)) blocksByDistrict[r.district].push(r.block);
  }
  return { records, report, grants, months, districts: Object.keys(blocksByDistrict).sort(), blocksByDistrict, files };
}

export function loadDataset() {
  return (cached ??= build());
}

/** Minimal record factory for synthetic unit-test fixtures. */
export function makeRecord(over: Partial<SchoolRecord> & { att?: number; enr?: number } = {}): SchoolRecord {
  const enr = over.enr ?? 10;
  const att = over.att ?? 5;
  const base: SchoolRecord = {
    id: "2025-09:S1",
    month: "2025-09",
    timestamp: "2025-09-01 10:00:00",
    schoolCode: "S1",
    schoolName: "School S1",
    district: "District A",
    block: "District A - Block 001",
    pblConducted: true,
    evidenceSubmitted: true,
    classesRaw: "Classes 6, 7 and 8",
    subjectRaw: "Math and Science",
    declaredGrades: [6, 7, 8],
    declaredSubjects: ["science", "math"],
    enrollment: { 6: enr, 7: enr, 8: enr },
    attendance: { 6: { science: att, math: att }, 7: { science: att, math: att }, 8: { science: att, math: att } },
    supplied: { totalEnrollment: enr * 3, totalAttendance: att * 6, attendanceRate: att / enr, riskStatus: "At Risk" },
    declarationMismatch: false,
    source: { file: "test.csv", row: 1 },
  };
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { att: _a, enr: _e, ...rest } = over;
  return { ...base, ...rest, id: `${rest.month ?? base.month}:${rest.schoolCode ?? base.schoolCode}` };
}
