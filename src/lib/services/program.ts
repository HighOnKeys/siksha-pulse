import {
  aggregateBlocks,
  aggregateDistricts,
  compareMetrics,
  computeMetrics,
  enrollmentMedians,
  filterRecords,
  findEnrollmentOutliers,
  schoolScoped,
  type Scope,
  gradeBreakdown,
  previousMonth,
  scopeFromFilters,
  subjectBreakdown,
} from "@/lib/metrics/aggregate";
import { assessMetrics } from "@/lib/metrics/risk";
import { INDICATORS, SMALL_SAMPLE_SCHOOLS } from "@/lib/config/risk";
import { fmtInt, fmtPct, fmtPp, monthLabel, shortBlock } from "@/lib/format";
import type {
  GeographyMetrics,
  Grade,
  IndicatorKey,
  MonthKey,
  PriorityLevel,
  ProgramFilters,
  ProgramInsight,
  ProgramMetrics,
  RecommendedAction,
  RiskStatusOrNoData,
  SchoolRecord,
  Subject,
} from "@/lib/types";

export interface DatasetLike {
  records: SchoolRecord[];
  months: MonthKey[];
  districts: string[];
  blocksByDistrict: Record<string, string[]>;
}

/** Compact, serializable row for district/block tables. */
export interface GeoRow {
  key: string;
  name: string;
  shortName: string;
  level: "district" | "block";
  district: string;
  schools: number;
  blockCount?: number;
  participating: number;
  participation: number | null;
  evidence: number | null;
  attendance: number | null;
  participationChangePp: number | null;
  evidenceChangePp: number | null;
  attendanceChangePp: number | null;
  status: RiskStatusOrNoData;
  indicatorStatus: Record<IndicatorKey, RiskStatusOrNoData>;
  priority: PriorityLevel;
  gapScore: number;
  explanation: string;
  followUps: string[];
  smallSample: boolean;
  /** Schools in this geography with a flagged class-enrollment outlier (in the active grade scope). */
  outlierSchools: number;
  rank: number;
}

export function toGeoRow(g: GeographyMetrics, rank: number, outlierSchools = 0): GeoRow {
  const ind = Object.fromEntries(g.risk.indicators.map((i) => [i.indicator, i.status])) as Record<IndicatorKey, RiskStatusOrNoData>;
  return {
    key: g.key,
    name: g.name,
    shortName: g.level === "block" ? shortBlock(g.name) : g.name,
    level: g.level,
    district: g.district,
    schools: g.metrics.totalSchools,
    blockCount: g.blockCount,
    participating: g.metrics.participatingSchools,
    participation: g.metrics.participation.value,
    evidence: g.metrics.evidence.value,
    attendance: g.metrics.attendance.value,
    participationChangePp: g.comparison.participation.absoluteChange,
    evidenceChangePp: g.comparison.evidence.absoluteChange,
    attendanceChangePp: g.comparison.attendance.absoluteChange,
    status: g.risk.overallStatus,
    indicatorStatus: ind,
    priority: g.risk.priority,
    gapScore: g.risk.gapScore,
    explanation: g.risk.explanation,
    followUps: g.risk.indicators.filter((i) => i.status !== "On Track").map((i) => `${i.label}: ${i.followUp}`),
    smallSample: g.risk.smallSample,
    outlierSchools,
    rank,
  };
}

export function normalizeFilters(ds: DatasetLike, input: Partial<Record<keyof ProgramFilters, string | number | undefined>>): ProgramFilters {
  const month = ds.months.includes(String(input.month)) ? String(input.month) : ds.months[ds.months.length - 1];
  const district = input.district && ds.districts.includes(String(input.district)) ? String(input.district) : undefined;
  const allBlocks = district ? ds.blocksByDistrict[district] : Object.values(ds.blocksByDistrict).flat();
  const block = input.block && allBlocks.includes(String(input.block)) ? String(input.block) : undefined;
  const g = Number(input.grade);
  const grade = g === 6 || g === 7 || g === 8 ? (g as Grade) : undefined;
  const subject = input.subject === "science" || input.subject === "math" ? (input.subject as Subject) : undefined;
  // A block implies its district.
  const resolvedDistrict = district ?? (block ? ds.records.find((r) => r.block === block)?.district : undefined);
  return { month, district: resolvedDistrict, block, grade, subject };
}

export function describeScope(f: ProgramFilters): string {
  const parts = [monthLabel(f.month)];
  if (f.block) parts.push(f.block);
  else if (f.district) parts.push(f.district);
  else parts.push("all districts");
  if (f.grade) parts.push(`Class ${f.grade}`);
  if (f.subject) parts.push(f.subject === "math" ? "Math" : "Science");
  return parts.join(" · ");
}

export function getProgramView(ds: DatasetLike, filters: ProgramFilters) {
  const scope = scopeFromFilters(filters);
  const geo = filterRecords(ds.records, { district: filters.district, block: filters.block });
  const cur = geo.filter((r) => r.month === filters.month);
  const prevM = previousMonth(ds.months, filters.month);
  const metrics = computeMetrics(cur, filters.month, scope);
  const previous = prevM ? computeMetrics(geo.filter((r) => r.month === prevM), prevM, scope) : null;
  const comparison = compareMetrics(metrics, previous);
  const risk = assessMetrics(metrics);
  const trend = ds.months.map((m) => {
    const x = computeMetrics(geo.filter((r) => r.month === m), m, scope);
    return {
      month: m,
      label: monthLabel(m, true),
      participation: x.participation.value,
      evidence: x.evidence.value,
      attendance: x.attendance.value,
      participatingSchools: x.participatingSchools,
      evidenceSchools: x.evidenceSchools,
      totalAttendance: x.totalAttendance,
    };
  });
  const districts = aggregateDistricts(ds.records, { ...filters, block: undefined }, ds.months);
  const blocks = aggregateBlocks(ds.records, { ...filters, block: undefined }, ds.months);
  const schools = filters.block || filters.district ? cur : [];

  // Data-quality: class-enrollment outliers inside the active scope (flagged, never removed from headline metrics).
  const medians = enrollmentMedians(ds.records);
  const outliers = findEnrollmentOutliers(cur, medians, scope.grades);
  const outlierCodes = new Set(outliers.map((o) => o.schoolCode));
  const monthOutlierCodes = new Set(findEnrollmentOutliers(ds.records.filter((r) => r.month === filters.month), medians, scope.grades).map((o) => o.schoolCode));
  const countIn = (pred: (r: SchoolRecord) => boolean) => ds.records.filter((r) => r.month === filters.month && monthOutlierCodes.has(r.schoolCode) && pred(r)).length;
  const sensitivity = outliers.length ? computeMetrics(cur.filter((r) => !outlierCodes.has(r.schoolCode)), filters.month, scope) : null;
  const dataQuality = {
    outliers,
    medians,
    attendanceExcludingOutliers: sensitivity ? sensitivity.attendance : null,
    statusExcludingOutliers: sensitivity ? assessMetrics(sensitivity).overallStatus : null,
  };

  return {
    filters,
    scopeLabel: describeScope(filters),
    previousMonth: prevM,
    metrics,
    previous,
    comparison,
    risk,
    trend,
    districts: districts.map((d, i) => toGeoRow(d, i + 1, countIn((r) => r.district === d.key))),
    blocks: blocks.map((b, i) => toGeoRow(b, i + 1, countIn((r) => r.block === b.key))),
    grades: gradeBreakdown(cur, scope.subjects),
    subjects: subjectBreakdown(cur, scope.grades),
    schools: schools.map((r) => toSchoolRow(r, scope, outlierCodes.has(r.schoolCode))),
    dataQuality,
    insights: [...buildInsights(ds, filters, metrics, previous, districts, blocks), ...outlierInsights(cur, outliers, scope, filters.month)],
    options: {
      months: ds.months,
      districts: ds.districts,
      blocks: filters.district ? ds.blocksByDistrict[filters.district] : [],
    },
  };
}
export type ProgramView = ReturnType<typeof getProgramView>;

/** School row for the active scope: enrollment/attendance/rate/status follow the grade and subject filters. */
export function toSchoolRow(r: SchoolRecord, scope: Scope, enrollmentOutlier = false) {
  const s = schoolScoped(r, scope);
  return {
    id: r.id,
    schoolCode: r.schoolCode,
    schoolName: r.schoolName,
    district: r.district,
    block: r.block,
    pblConducted: r.pblConducted,
    evidenceSubmitted: r.evidenceSubmitted,
    classesRaw: r.classesRaw,
    subjectRaw: r.subjectRaw,
    enrollment: s.enrollment,
    attendance: s.attendance,
    attendanceRate: s.attendanceRate,
    riskStatus: s.status,
    declarationMismatch: r.declarationMismatch,
    enrollmentOutlier,
    source: `${r.source.file} · row ${r.source.row}`,
  };
}
export type SchoolRow = ReturnType<typeof toSchoolRow>;

/* ------------------------------ Insights ------------------------------ */

/** One data-quality insight per affected district: status as reported vs. excluding the outlier school(s). */
function outlierInsights(cur: SchoolRecord[], outliers: ReturnType<typeof findEnrollmentOutliers>, scope: Scope, month: MonthKey): ProgramInsight[] {
  const byDistrict = new Map<string, Set<string>>();
  for (const o of outliers) (byDistrict.get(o.district) ?? byDistrict.set(o.district, new Set()).get(o.district)!).add(o.schoolCode);
  return [...byDistrict.entries()].map(([district, codes]) => {
    const recs = cur.filter((r) => r.district === district);
    const asReported = computeMetrics(recs, month, scope);
    const excl = computeMetrics(recs.filter((r) => !codes.has(r.schoolCode)), month, scope);
    const list = outliers.filter((o) => o.district === district).map((o) => `${o.schoolCode} Class ${o.grade} enrollment ${fmtInt(o.enrollment)} (median ${fmtInt(o.median)})`);
    return {
      id: `outlier-${district}`,
      kind: "data-quality" as const,
      severity: "warning" as const,
      title: `${district}: enrollment outlier affects attendance`,
      detail: `${list.join("; ")}. Attendance as reported ${fmtPct(asReported.attendance.value)} (${assessMetrics(asReported).overallStatus}); excluding ${codes.size === 1 ? "this school" : "these schools"} ${fmtPct(excl.attendance.value)} (${assessMetrics(excl).overallStatus}). Verify the enrollment figure before acting on this classification.`,
    };
  });
}

const ppText = (v: number | null) => (v === null ? "n/a" : fmtPp(v, 1, true));

export function buildInsights(
  ds: DatasetLike,
  f: ProgramFilters,
  m: ProgramMetrics,
  prev: ProgramMetrics | null,
  districts: GeographyMetrics[],
  blocks: GeographyMetrics[],
): ProgramInsight[] {
  const out: ProgramInsight[] = [];
  const cmp = compareMetrics(m, prev);
  if (prev) {
    for (const k of ["participation", "evidence", "attendance"] as const) {
      const c = cmp[k];
      if (c.absoluteChange === null) continue;
      const up = c.absoluteChange > 0;
      out.push({
        id: `mom-${k}`,
        kind: "change",
        severity: up ? "positive" : c.absoluteChange < 0 ? "warning" : "neutral",
        title: `${INDICATORS[k].label} ${up ? "rose" : c.absoluteChange < 0 ? "fell" : "was unchanged"} ${ppText(c.absoluteChange)} vs ${monthLabel(prev.month, true)}`,
        detail: `${fmtPct(c.previous)} → ${fmtPct(c.current)} (relative change ${c.relativeChange === null ? "n/a" : `${c.relativeChange > 0 ? "+" : ""}${c.relativeChange.toFixed(1)}%`}). Month-over-month movement is descriptive and does not establish cause.`,
        metric: INDICATORS[k].label,
        value: fmtPct(c.current),
      });
    }
  }
  const risk = assessMetrics(m);
  for (const ind of risk.indicators) {
    if (ind.status === "On Track" || ind.status === "No Data") continue;
    out.push({
      id: `gap-${ind.indicator}`,
      kind: "gap",
      severity: ind.status === "Critical" || ind.status === "At Risk" ? "critical" : "warning",
      title: `${ind.label} is ${ind.status} at ${fmtPct(ind.value)}`,
      detail: ind.explanation,
      metric: ind.label,
      value: fmtPct(ind.value),
    });
  }
  const crit = districts.filter((d) => d.risk.overallStatus === "Critical");
  const critBlocks = blocks.filter((b) => b.risk.overallStatus === "Critical");
  if (!f.block && (crit.length || critBlocks.length)) {
    out.push({
      id: "critical-geos",
      kind: "risk",
      severity: "critical",
      title: `${crit.length} district(s) and ${critBlocks.length} block(s) classified Critical`,
      detail: crit.length ? `Critical districts: ${crit.map((d) => `${d.name} (${d.metrics.totalSchools} schools)`).join(", ")}.` : "No district is Critical overall; critical blocks sit inside otherwise better-performing districts.",
    });
  }
  const movers = districts.filter((d) => d.comparison.attendance.absoluteChange !== null && d.metrics.totalSchools >= SMALL_SAMPLE_SCHOOLS);
  if (movers.length > 1 && prev) {
    const sorted = [...movers].sort((a, b) => b.comparison.attendance.absoluteChange! - a.comparison.attendance.absoluteChange!);
    const best = sorted[0],
      worst = sorted[sorted.length - 1];
    out.push({
      id: "best-mover",
      kind: "achievement",
      severity: "positive",
      title: `Largest attendance gain: ${best.name} (${ppText(best.comparison.attendance.absoluteChange)})`,
      detail: `${fmtPct(best.comparison.attendance.previous)} → ${fmtPct(best.comparison.attendance.current)} across ${best.metrics.totalSchools} schools.`,
    });
    if (worst.comparison.attendance.absoluteChange! < 0)
      out.push({
        id: "worst-mover",
        kind: "change",
        severity: "warning",
        title: `Attendance declined in ${worst.name} (${ppText(worst.comparison.attendance.absoluteChange)})`,
        detail: `${fmtPct(worst.comparison.attendance.previous)} → ${fmtPct(worst.comparison.attendance.current)} across ${worst.metrics.totalSchools} schools.`,
      });
  }
  const grades = gradeBreakdown(filterRecords(ds.records, f), m.scope.subjects).filter((g) => g.attendanceRate !== null);
  if (!f.grade && grades.length > 1) {
    const low = [...grades].sort((a, b) => a.attendanceRate! - b.attendanceRate!)[0];
    out.push({
      id: "low-grade",
      kind: "gap",
      severity: low.status === "On Track" ? "neutral" : "warning",
      title: `Class ${low.grade} has the lowest attendance (${fmtPct(low.attendanceRate)})`,
      detail: `${fmtInt(low.attendance)} attendance across ${fmtInt(low.seatSessions)} seat-sessions; status ${low.status}.`,
    });
  }
  const small = districts.filter((d) => d.risk.smallSample).length;
  if (small && !f.district)
    out.push({
      id: "small-samples",
      kind: "data-quality",
      severity: "neutral",
      title: `${small} district(s) have fewer than ${SMALL_SAMPLE_SCHOOLS} schools`,
      detail: "Rates for very small geographies swing sharply month to month; they are flagged rather than excluded.",
    });
  return out;
}

/* --------------------------- Recommended actions --------------------------- */

const OWNER: Record<IndicatorKey, string> = {
  participation: "District Coordinator",
  evidence: "M&E Lead",
  attendance: "Block Resource Person",
};
const DUE_DAYS: Record<PriorityLevel, number> = { P1: 14, P2: 21, P3: 30, P4: 45 };

/** Proposed due date derived deterministically from the reporting month end (not wall-clock). */
export function proposedDueDate(month: MonthKey, priority: PriorityLevel): string {
  const [y, mo] = month.split("-").map(Number);
  const end = new Date(Date.UTC(y, mo, 0)); // last day of reporting month
  end.setUTCDate(end.getUTCDate() + DUE_DAYS[priority]);
  return end.toISOString().slice(0, 10);
}

function worstIndicator(g: GeographyMetrics) {
  return [...g.risk.indicators].filter((i) => i.gapToTarget !== null).sort((a, b) => b.gapToTarget! - a.gapToTarget!)[0];
}

export function buildRecommendedActions(
  ds: DatasetLike,
  f: ProgramFilters,
  m: ProgramMetrics,
  districts: GeographyMetrics[],
  blocks: GeographyMetrics[],
  limit = 6,
): RecommendedAction[] {
  const actions: RecommendedAction[] = [];
  const push = (a: Omit<RecommendedAction, "id" | "proposedStatus" | "proposedDueDate">) =>
    actions.push({ ...a, id: `ACT-${String(actions.length + 1).padStart(2, "0")}`, proposedDueDate: proposedDueDate(f.month, a.priority), proposedStatus: "Proposed" });

  const eligible = (g: GeographyMetrics) => g.metrics.totalSchools >= SMALL_SAMPLE_SCHOOLS && g.risk.priority !== "P4";
  const geoPool = f.district ? blocks : districts;
  for (const g of geoPool.filter(eligible).slice(0, 3)) {
    const w = worstIndicator(g);
    if (!w || (w.gapToTarget ?? 0) <= 0) continue;
    push({
      title: `Improve ${w.label.toLowerCase()} in ${g.level === "block" ? shortBlock(g.name) : g.name}`,
      target: g.level === "block" ? `${g.district} › ${shortBlock(g.name)}` : g.name,
      targetLevel: g.level,
      reason: `${g.risk.overallStatus} (${g.risk.priority}); ${w.label.toLowerCase()} is the largest gap. ${w.followUp}`,
      supportingMetric: `${w.label} ${fmtPct(w.value)} (${fmtInt(w.numerator)}/${fmtInt(w.denominator)}), ${fmtPp(w.gapToTarget)} below target`,
      priority: g.risk.priority,
      proposedOwner: OWNER[w.indicator],
    });
  }
  if (!f.block) {
    const critBlock = blocks.filter((b) => b.risk.overallStatus === "Critical" && b.metrics.totalSchools >= 3 && !actions.some((a) => a.target.includes(shortBlock(b.name)) && a.target.includes(b.district)))[0];
    if (critBlock) {
      const w = worstIndicator(critBlock);
      push({
        title: `Diagnostic visit to ${critBlock.name}`,
        target: `${critBlock.district} › ${shortBlock(critBlock.name)}`,
        targetLevel: "block",
        reason: `Block classified Critical. ${critBlock.risk.explanation}`,
        supportingMetric: `${w.label} ${fmtPct(w.value)} across ${critBlock.metrics.totalSchools} schools`,
        priority: "P1",
        proposedOwner: "Program Manager",
      });
    }
  }
  if (!f.grade) {
    const grades = gradeBreakdown(filterRecords(ds.records, f), m.scope.subjects).filter((g) => g.attendanceRate !== null && g.status !== "On Track");
    const low = grades.sort((a, b) => a.attendanceRate! - b.attendanceRate!)[0];
    if (low)
      push({
        title: `Strengthen Class ${low.grade} PBL session attendance`,
        target: `Class ${low.grade}`,
        targetLevel: "grade",
        reason: `Lowest grade-level attendance in scope (${low.status}).`,
        supportingMetric: `Class ${low.grade} attendance ${fmtPct(low.attendanceRate)} (${fmtInt(low.attendance)}/${fmtInt(low.seatSessions)} seat-sessions)`,
        priority: low.status === "Critical" ? "P1" : low.status === "At Risk" ? "P2" : "P3",
        proposedOwner: "Academic Lead",
      });
  }
  const ev = assessMetrics(m).indicators.find((i) => i.indicator === "evidence")!;
  if (ev.status !== "On Track" && ev.status !== "No Data")
    push({
      title: "Close the evidence-submission gap before the next review",
      target: f.district ?? "Program",
      targetLevel: f.district ? "district" : "program",
      reason: ev.explanation,
      supportingMetric: `${fmtInt(m.participatingSchools - m.evidenceSchools)} PBL-conducting schools without evidence`,
      priority: ev.status === "Critical" ? "P1" : ev.status === "At Risk" ? "P2" : "P3",
      proposedOwner: "M&E Lead",
    });
  return actions.slice(0, limit);
}

/* ------------------------------ Review summary ------------------------------ */

export function buildReviewSummary(ds: DatasetLike, f: ProgramFilters) {
  const view = getProgramView(ds, f);
  const districtsFull = aggregateDistricts(ds.records, { ...f, block: undefined }, ds.months);
  const blocksFull = aggregateBlocks(ds.records, { ...f, block: undefined }, ds.months);
  const m = view.metrics;
  const c = view.comparison;
  const prev = view.previousMonth;
  const riskInd = view.risk.indicators;

  const achievements = [
    ...riskInd.filter((i) => i.status === "On Track").map((i) => `${i.label} meets the 75% target at ${fmtPct(i.value)}.`),
    ...(["participation", "evidence", "attendance"] as const)
      .filter((k) => (c[k].absoluteChange ?? 0) > 0)
      .map((k) => `${INDICATORS[k].label} improved ${ppText(c[k].absoluteChange)} since ${monthLabel(prev!, true)} (${fmtPct(c[k].previous)} → ${fmtPct(c[k].current)}).`),
    ...view.districts.filter((d) => d.status === "On Track").slice(0, 3).map((d) => `${d.name} is On Track on all three indicators (${d.schools} schools).`),
  ];
  const changes = prev
    ? (["participation", "evidence", "attendance"] as const).map(
        (k) =>
          `${INDICATORS[k].label}: ${fmtPct(c[k].previous)} → ${fmtPct(c[k].current)} (${ppText(c[k].absoluteChange)}; relative ${c[k].relativeChange === null ? "n/a" : `${c[k].relativeChange! > 0 ? "+" : ""}${c[k].relativeChange!.toFixed(1)}%`}).`,
      )
    : [`${monthLabel(f.month)} is the first reporting month; no prior month to compare.`];
  const gaps = riskInd.filter((i) => i.status !== "On Track").map((i) => i.explanation);
  // Full lists, ranked by priority. The UI and narrative show the top entries and state the total — nothing is silently dropped.
  const critDistricts = view.districts.filter((d) => d.status === "Critical" || d.status === "At Risk");
  const critBlocks = view.blocks.filter((b) => b.status === "Critical");
  const priorityIndicators = [...riskInd].sort((a, b) => (b.gapToTarget ?? 0) - (a.gapToTarget ?? 0)).filter((i) => (i.gapToTarget ?? 0) > 0);
  const discussion = [
    priorityIndicators[0] ? `What is driving ${priorityIndicators[0].label.toLowerCase()} at ${fmtPct(priorityIndicators[0].value)}, and which blocks should be prioritised for support?` : null,
    critDistricts[0] ? `${critDistricts[0].name} is ${critDistricts[0].status}: ${critDistricts[0].explanation} Who owns the follow-up?` : null,
    m.participatingSchools > m.evidenceSchools ? `${fmtInt(m.participatingSchools - m.evidenceSchools)} schools conducted PBL without submitting evidence — is the barrier process, connectivity, or awareness?` : null,
    critBlocks.length ? `${critBlocks.length} block(s) are Critical. Should diagnostic visits be sequenced by school count or by severity?` : null,
    view.districts.some((d) => d.smallSample) ? "Several districts have fewer than 10 schools. Should small geographies be reviewed together to avoid over-reacting to noise?" : null,
  ].filter(Boolean) as string[];
  const actions = buildRecommendedActions(ds, f, m, districtsFull, blocksFull);
  const overview = `${view.scopeLabel}: ${fmtInt(m.participatingSchools)} of ${fmtInt(m.totalSchools)} schools conducted PBL (${fmtPct(m.participation.value)}); ${fmtPct(m.evidence.value)} of those submitted evidence; attendance was ${fmtPct(m.attendance.value)} of enrolled seat-sessions. Overall status: ${view.risk.overallStatus}.`;
  return {
    view,
    sections: {
      overview,
      achievements: achievements.length ? achievements : ["No indicator met the target or improved this month."],
      changes,
      gaps: gaps.length ? gaps : ["No indicator is below target in this scope."],
      criticalDistricts: critDistricts,
      criticalBlocks: critBlocks,
      priorityIndicators,
      discussion,
      actions,
    },
  };
}
export type ReviewSummary = ReturnType<typeof buildReviewSummary>;
