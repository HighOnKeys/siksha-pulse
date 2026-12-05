import { safeDiv } from "@/lib/format";
import { assessMetrics, classifyRisk, rankByPriority } from "@/lib/metrics/risk";
import {
  GRADES,
  SUBJECTS,
  type BlockMetrics,
  type DistrictMetrics,
  type Grade,
  type GradeMetrics,
  type MetricChange,
  type MonthKey,
  type MonthlyComparison,
  type ProgramFilters,
  type ProgramMetrics,
  type RateMetric,
  type RiskStatus,
  type SchoolRecord,
  type Subject,
  type SubjectMetrics,
} from "@/lib/types";

export interface Scope {
  grades: Grade[];
  subjects: Subject[];
}

export const FULL_SCOPE: Scope = { grades: [...GRADES], subjects: [...SUBJECTS] };

export function scopeFromFilters(f: Pick<ProgramFilters, "grade" | "subject">): Scope {
  return {
    grades: f.grade ? [f.grade] : [...GRADES],
    subjects: f.subject ? [f.subject] : [...SUBJECTS],
  };
}

function rate(numerator: number, denominator: number): RateMetric {
  return { numerator, denominator, value: safeDiv(numerator, denominator) };
}

/** Geography filter (month + district + block). Grade/subject are applied as a measurement scope. */
export function filterRecords(records: SchoolRecord[], f: Partial<ProgramFilters>): SchoolRecord[] {
  return records.filter(
    (r) =>
      (!f.month || r.month === f.month) &&
      (!f.district || r.district === f.district) &&
      (!f.block || r.block === f.block),
  );
}

export function recordAttendance(r: SchoolRecord, scope: Scope): { enrollment: number; attendance: number; seatSessions: number } {
  let enrollment = 0,
    attendance = 0;
  for (const g of scope.grades) {
    enrollment += r.enrollment[g];
    for (const s of scope.subjects) attendance += r.attendance[g][s];
  }
  return { enrollment, attendance, seatSessions: enrollment * scope.subjects.length };
}

/**
 * Core weighted aggregation. Rates are always Σnumerator / Σdenominator —
 * never an average of per-school percentages.
 *
 *  participation = conducting schools / all schools
 *  evidence      = (conducted AND evidence) / conducting schools
 *  attendance    = Σ session attendance in scope / Σ (enrollment in scope × subjects in scope)
 *
 * Unfiltered, the attendance formula reduces exactly to the supplied
 * "total attendance / (2 × total enrollment)".
 */
export function computeMetrics(records: SchoolRecord[], month: MonthKey, scope: Scope = FULL_SCOPE): ProgramMetrics {
  const schools = new Set<string>();
  let participating = 0,
    evidence = 0,
    enrollment = 0,
    attendance = 0,
    seat = 0,
    condAtt = 0,
    condSeat = 0;
  const dist: Record<RiskStatus, number> = { "On Track": 0, Behind: 0, "At Risk": 0, Critical: 0 };
  for (const r of records) {
    schools.add(r.schoolCode);
    if (r.pblConducted) participating++;
    if (r.pblConducted && r.evidenceSubmitted) evidence++;
    const a = recordAttendance(r, scope);
    enrollment += a.enrollment;
    attendance += a.attendance;
    seat += a.seatSessions;
    if (r.pblConducted) {
      condAtt += a.attendance;
      condSeat += a.seatSessions;
    }
    dist[r.supplied.riskStatus]++;
  }
  return {
    month,
    totalSchools: schools.size,
    participatingSchools: participating,
    participation: rate(participating, schools.size),
    evidenceSchools: evidence,
    evidence: rate(evidence, participating),
    totalEnrollment: enrollment,
    totalAttendance: attendance,
    attendanceSeatSessions: seat,
    attendance: rate(attendance, seat),
    attendanceAmongConducting: rate(condAtt, condSeat),
    schoolRiskDistribution: dist,
    scope,
  };
}

/* --------------------------- Month-over-month -------------------------- */

export function changeOf(current: number | null, previous: number | null, kind: "rate" | "count"): MetricChange {
  if (current === null || previous === null) return { current, previous, absoluteChange: null, relativeChange: null, kind };
  const absoluteChange = kind === "rate" ? (current - previous) * 100 : current - previous;
  const relativeChange = previous !== 0 ? ((current - previous) / previous) * 100 : null;
  return { current, previous, absoluteChange, relativeChange, kind };
}

export function compareMetrics(current: ProgramMetrics, previous: ProgramMetrics | null): MonthlyComparison {
  const p = previous;
  return {
    month: current.month,
    previousMonth: p?.month ?? null,
    participation: changeOf(current.participation.value, p?.participation.value ?? null, "rate"),
    evidence: changeOf(current.evidence.value, p?.evidence.value ?? null, "rate"),
    attendance: changeOf(current.attendance.value, p?.attendance.value ?? null, "rate"),
    participatingSchools: changeOf(current.participatingSchools, p?.participatingSchools ?? null, "count"),
    totalAttendance: changeOf(current.totalAttendance, p?.totalAttendance ?? null, "count"),
  };
}

export function previousMonth(months: MonthKey[], month: MonthKey): MonthKey | null {
  const sorted = [...months].sort();
  const i = sorted.indexOf(month);
  return i > 0 ? sorted[i - 1] : null;
}

/* ------------------------- Geography aggregation ------------------------ */

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    const arr = m.get(k);
    if (arr) arr.push(it);
    else m.set(k, [it]);
  }
  return m;
}

function buildGeo(
  level: "district" | "block",
  records: SchoolRecord[],
  filters: ProgramFilters,
  months: MonthKey[],
) {
  const scope = scopeFromFilters(filters);
  const prevMonth = previousMonth(months, filters.month);
  const base = filterRecords(records, { district: filters.district, block: filters.block });
  const keyOf = (r: SchoolRecord) => (level === "district" ? r.district : r.block);
  const cur = groupBy(base.filter((r) => r.month === filters.month), keyOf);
  const prev = prevMonth ? groupBy(base.filter((r) => r.month === prevMonth), keyOf) : new Map<string, SchoolRecord[]>();
  const out = [...cur.entries()].map(([key, recs]) => {
    const metrics = computeMetrics(recs, filters.month, scope);
    const prevRecs = prev.get(key);
    const previous = prevRecs && prevMonth ? computeMetrics(prevRecs, prevMonth, scope) : null;
    return {
      key,
      name: key,
      level,
      district: recs[0].district,
      metrics,
      previous,
      comparison: compareMetrics(metrics, previous),
      risk: assessMetrics(metrics),
      blockCount: level === "district" ? new Set(recs.map((r) => r.block)).size : undefined,
    };
  });
  return rankByPriority(out);
}

export function aggregateDistricts(records: SchoolRecord[], filters: ProgramFilters, months: MonthKey[]): DistrictMetrics[] {
  return buildGeo("district", records, filters, months) as DistrictMetrics[];
}

export function aggregateBlocks(records: SchoolRecord[], filters: ProgramFilters, months: MonthKey[]): BlockMetrics[] {
  return buildGeo("block", records, filters, months) as BlockMetrics[];
}

/* --------------------------- Grade / subject --------------------------- */

export function gradeBreakdown(records: SchoolRecord[], subjects: Subject[] = [...SUBJECTS]): GradeMetrics[] {
  const conducting = records.filter((r) => r.pblConducted);
  return GRADES.map((grade) => {
    const m = computeMetrics(records, "", { grades: [grade], subjects });
    const declared = conducting.filter((r) => r.declaredGrades.includes(grade)).length;
    return {
      grade,
      enrollment: m.totalEnrollment,
      attendance: m.totalAttendance,
      seatSessions: m.attendanceSeatSessions,
      attendanceRate: m.attendance.value,
      status: classifyRisk(m.attendance.value),
      declaredCoverage: rate(declared, conducting.length),
    };
  });
}

export function subjectBreakdown(records: SchoolRecord[], grades: Grade[] = [...GRADES]): SubjectMetrics[] {
  const conducting = records.filter((r) => r.pblConducted);
  return SUBJECTS.map((subject) => {
    const m = computeMetrics(records, "", { grades, subjects: [subject] });
    const declared = conducting.filter((r) => r.declaredSubjects.includes(subject)).length;
    return {
      subject,
      enrollment: m.totalEnrollment,
      attendance: m.totalAttendance,
      seatSessions: m.attendanceSeatSessions,
      attendanceRate: m.attendance.value,
      status: classifyRisk(m.attendance.value),
      declaredCoverage: rate(declared, conducting.length),
    };
  });
}
