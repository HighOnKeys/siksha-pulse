import type { FinanceRow, GrantDataset } from "@/lib/data/grants-ingest";
import { computeMetrics, enrollmentMedians, filterRecords, findEnrollmentOutliers } from "@/lib/metrics/aggregate";
import { assessMetrics } from "@/lib/metrics/risk";
import { fmtInt, fmtPct, safeDiv } from "@/lib/format";
import type {
  EvidenceAsset,
  GrantBudgetLine,
  GrantFinance,
  GrantPerformance,
  MonthKey,
  ProgramMetrics,
  ReconciliationRow,
  SchoolRecord,
} from "@/lib/types";

/** Rate tolerance for reconciling supplied 4-decimal rates against recomputed values. */
const RATE_TOLERANCE = 0.00051;

/**
 * Finance aggregation for one grant and month.
 *  - approved budget: Σ approved over DISTINCT budget lines, taken once per grant
 *    (the per-line approved value repeats every month and must not be summed across months)
 *  - monthly utilized: Σ monthly_utilized_units for the month's lines
 *  - cumulative utilized: Σ cumulative_utilized_units for the month's lines (never Σ monthly across months)
 *  - cumulative utilization rate: cumulative utilized ÷ approved budget
 */
export function computeGrantFinance(rows: FinanceRow[], grantId: string, month: MonthKey): GrantFinance | null {
  const grantRows = rows.filter((r) => r.grant_id === grantId);
  const monthRows = grantRows.filter((r) => r.reporting_month === month);
  if (!monthRows.length) return null;
  const warnings: string[] = [];

  // Approved budget per line must be constant across months.
  const approvedByLine = new Map<string, number>();
  for (const r of grantRows) {
    const prev = approvedByLine.get(r.budget_line);
    if (prev !== undefined && prev !== r.approved_budget_units)
      warnings.push(`Approved budget for “${r.budget_line}” changes across months (${prev} vs ${r.approved_budget_units}); latest value used.`);
    approvedByLine.set(r.budget_line, r.approved_budget_units);
  }
  const approvedBudget = [...approvedByLine.values()].reduce((s, v) => s + v, 0);

  const months = [...new Set(grantRows.map((r) => r.reporting_month))].sort();
  const prevMonth = months[months.indexOf(month) - 1];

  const lines: GrantBudgetLine[] = monthRows.map((r) => {
    const prevRow = prevMonth ? grantRows.find((x) => x.reporting_month === prevMonth && x.budget_line === r.budget_line) : undefined;
    const expectedCumulative = prevMonth ? (prevRow ? prevRow.cumulative_utilized_units + r.monthly_utilized_units : null) : r.monthly_utilized_units;
    const chainConsistent = expectedCumulative === null || expectedCumulative === r.cumulative_utilized_units;
    const computedRate = safeDiv(r.cumulative_utilized_units, r.approved_budget_units);
    if (!chainConsistent)
      warnings.push(
        `“${r.budget_line}”: supplied cumulative ${r.cumulative_utilized_units} ≠ previous cumulative + monthly (${expectedCumulative}). Supplied cumulative value used.`,
      );
    if (computedRate !== null && Math.abs(computedRate - r.cumulative_utilization_rate) > RATE_TOLERANCE)
      warnings.push(
        `“${r.budget_line}”: supplied line rate ${fmtPct(r.cumulative_utilization_rate, 2)} differs from cumulative ÷ approved (${fmtPct(computedRate, 2)}). Recomputed rate used.`,
      );
    return {
      budgetLine: r.budget_line,
      approved: r.approved_budget_units,
      monthlyUtilized: r.monthly_utilized_units,
      cumulativeUtilized: r.cumulative_utilized_units,
      suppliedRate: r.cumulative_utilization_rate,
      computedRate,
      expectedCumulative,
      chainConsistent,
      financeNote: r.finance_note,
      source: r.source,
    };
  });

  const cumulativeUtilized = lines.reduce((s, l) => s + l.cumulativeUtilized, 0);
  return {
    grantId,
    month,
    approvedBudget,
    monthlyUtilized: lines.reduce((s, l) => s + l.monthlyUtilized, 0),
    cumulativeUtilized,
    cumulativeUtilizationRate: safeDiv(cumulativeUtilized, approvedBudget),
    lines,
    warnings,
  };
}

export function grantEvidence(evidence: EvidenceAsset[], grantId: string, month: MonthKey) {
  const forGrant = evidence.filter((e) => e.grantId === grantId);
  return {
    thisMonth: forGrant.filter((e) => e.month === month),
    earlier: forGrant.filter((e) => e.month < month),
    later: forGrant.filter((e) => e.month > month),
  };
}

/** Recompute grant performance from raw PBL records for the grant's covered districts. */
export function recomputeGrantPerformance(
  records: SchoolRecord[],
  coveredDistricts: string[],
  month: MonthKey,
) {
  const recs = filterRecords(records, { month }).filter((r) => coveredDistricts.includes(r.district));
  const metrics = computeMetrics(recs, month);
  const outliers = findEnrollmentOutliers(recs, enrollmentMedians(records));
  const codes = new Set(outliers.map((o) => o.schoolCode));
  const excl = outliers.length ? computeMetrics(recs.filter((r) => !codes.has(r.schoolCode)), month) : null;
  return {
    metrics,
    risk: assessMetrics(metrics),
    recordCount: recs.length,
    outliers,
    attendanceExcludingOutliers: excl ? excl.attendance : null,
    statusExcludingOutliers: excl ? assessMetrics(excl).overallStatus : null,
  };
}

export function reconcilePerformance(p: GrantPerformance, m: ProgramMetrics): ReconciliationRow[] {
  const near = (a: number, b: number | null) => b !== null && Math.abs(a - b) <= RATE_TOLERANCE;
  const evidenceOfAll = safeDiv(m.evidenceSchools, m.totalSchools);
  return [
    { metric: "Sampled school records", supplied: fmtInt(p.sampledSchoolRecords), recomputed: fmtInt(m.totalSchools), matches: p.sampledSchoolRecords === m.totalSchools },
    { metric: "Schools completed PBL", supplied: fmtInt(p.schoolsCompletedPbl), recomputed: fmtInt(m.participatingSchools), matches: p.schoolsCompletedPbl === m.participatingSchools },
    { metric: "PBL completion rate", supplied: fmtPct(p.pblCompletionRate), recomputed: fmtPct(m.participation.value), matches: near(p.pblCompletionRate, m.participation.value) },
    { metric: "Schools with evidence", supplied: fmtInt(p.schoolsWithEvidence), recomputed: fmtInt(m.evidenceSchools), matches: p.schoolsWithEvidence === m.evidenceSchools },
    {
      metric: "Evidence submission rate",
      supplied: fmtPct(p.evidenceSubmissionRate),
      recomputed: fmtPct(m.evidence.value),
      matches: near(p.evidenceSubmissionRate, m.evidence.value),
      note: near(p.evidenceSubmissionRate, evidenceOfAll)
        ? `Supplied rate uses ALL sampled schools as denominator (${fmtInt(m.evidenceSchools)} ÷ ${fmtInt(m.totalSchools)} = ${fmtPct(evidenceOfAll)}). SikshaPulse uses PBL-conducting schools (${fmtInt(m.evidenceSchools)} ÷ ${fmtInt(m.participatingSchools)}), per the assignment definition.`
        : undefined,
    },
    { metric: "Total enrollment", supplied: fmtInt(p.totalEnrollment), recomputed: fmtInt(m.totalEnrollment), matches: p.totalEnrollment === m.totalEnrollment },
    { metric: "Total attendance", supplied: fmtInt(p.totalAttendance), recomputed: fmtInt(m.totalAttendance), matches: p.totalAttendance === m.totalAttendance },
    { metric: "Attendance rate", supplied: fmtPct(p.attendanceRate), recomputed: fmtPct(m.attendance.value), matches: near(p.attendanceRate, m.attendance.value) },
  ];
}

export function getGrantBundle(grants: GrantDataset, records: SchoolRecord[], grantId: string, month: MonthKey) {
  const profile = grants.profiles.find((p) => p.grantId === grantId);
  if (!profile) return null;
  const performance = grants.performance.find((p) => p.grantId === grantId && p.month === month) ?? null;
  const finance = computeGrantFinance(grants.finance, grantId, month);
  const recomputed = recomputeGrantPerformance(records, profile.coveredDistricts, month);
  const reconciliation = performance ? reconcilePerformance(performance, recomputed.metrics) : [];
  const financeTrend = [...new Set(grants.finance.filter((r) => r.grant_id === grantId).map((r) => r.reporting_month))]
    .sort()
    .map((m) => computeGrantFinance(grants.finance, grantId, m)!)
    .map((f) => ({ month: f.month, monthlyUtilized: f.monthlyUtilized, cumulativeUtilized: f.cumulativeUtilized, rate: f.cumulativeUtilizationRate }));
  const months = [...new Set(grants.performance.filter((p) => p.grantId === grantId).map((p) => p.month))].sort();
  return {
    profile,
    performance,
    finance,
    financeTrend,
    recomputed,
    reconciliation,
    evidence: grantEvidence(grants.evidence, grantId, month),
    months,
  };
}
export type GrantBundle = NonNullable<ReturnType<typeof getGrantBundle>>;
