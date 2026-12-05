import {
  FOLLOW_UPS,
  INDICATORS,
  RISK_BANDS,
  RISK_ORDER,
  RISK_THRESHOLDS,
  SMALL_SAMPLE_SCHOOLS,
  STATUS_PRIORITY,
  TARGET,
} from "@/lib/config/risk";
import type {
  IndicatorAssessment,
  IndicatorKey,
  PriorityLevel,
  ProgramMetrics,
  RateMetric,
  RiskAssessment,
  RiskStatus,
  RiskStatusOrNoData,
} from "@/lib/types";
import { fmtInt, fmtPct, fmtPp } from "@/lib/format";

/** Classify a rate (fraction 0–1). No rounding is applied before comparison. */
export function classifyRisk(value: number): RiskStatus;
export function classifyRisk(value: number | null | undefined): RiskStatusOrNoData;
export function classifyRisk(value: number | null | undefined): RiskStatusOrNoData {
  if (value === null || value === undefined || Number.isNaN(value)) return "No Data";
  if (value >= RISK_THRESHOLDS.onTrack) return "On Track";
  if (value >= RISK_THRESHOLDS.behind) return "Behind";
  if (value >= RISK_THRESHOLDS.atRisk) return "At Risk";
  return "Critical";
}

/** Percentage points below the On Track target; 0 when at/above target; null when no data. */
export function gapToTarget(value: number | null, target = TARGET): number | null {
  if (value === null) return null;
  return Math.max(0, (target - value) * 100);
}

export function worstStatus(statuses: RiskStatusOrNoData[]): RiskStatusOrNoData {
  const valid = statuses.filter((s) => s !== "No Data");
  if (!valid.length) return "No Data";
  return valid.reduce((a, b) => (RISK_ORDER[b] > RISK_ORDER[a] ? b : a));
}

export function assessIndicator(indicator: IndicatorKey, rate: RateMetric): IndicatorAssessment {
  const def = INDICATORS[indicator];
  const status = classifyRisk(rate.value);
  const gap = gapToTarget(rate.value);
  let explanation: string;
  if (status === "No Data") {
    explanation = `${def.label} cannot be calculated: the denominator (${def.denominator}) is 0 in this scope.`;
  } else {
    const unit = indicator === "attendance" ? "seat-sessions" : "schools";
    const position = gap && gap > 0 ? `${fmtPp(gap)} below the ${fmtPct(TARGET, 0)} target` : `at or above the ${fmtPct(TARGET, 0)} target`;
    explanation = `${def.label} is ${fmtPct(rate.value)} (${fmtInt(rate.numerator)} of ${fmtInt(rate.denominator)} ${unit}), ${position}, which falls in the ${status} band (${RISK_BANDS[status as RiskStatus]}).`;
  }
  return {
    indicator,
    label: def.label,
    value: rate.value,
    numerator: rate.numerator,
    denominator: rate.denominator,
    target: TARGET,
    status,
    gapToTarget: gap,
    band: status === "No Data" ? "—" : RISK_BANDS[status],
    explanation,
    followUp: status === "No Data" ? "Confirm data collection for this scope." : FOLLOW_UPS[indicator][status],
  };
}

/**
 * Assess a geography or scope. Overall status = worst indicator status
 * (conservative: a geography is only On Track if every indicator is).
 */
export function assessMetrics(m: ProgramMetrics): RiskAssessment {
  const indicators = [
    assessIndicator("participation", m.participation),
    assessIndicator("evidence", m.evidence),
    assessIndicator("attendance", m.attendance),
  ];
  const overall = worstStatus(indicators.map((i) => i.status));
  const gapScore = indicators.reduce((s, i) => s + (i.gapToTarget ?? 0), 0);
  const priority: PriorityLevel = overall === "No Data" ? "P4" : STATUS_PRIORITY[overall];
  const drivers = indicators.filter((i) => i.status !== "On Track" && i.status !== "No Data");
  const smallSample = m.totalSchools < SMALL_SAMPLE_SCHOOLS;
  let explanation: string;
  if (overall === "No Data") explanation = "No school records in this scope.";
  else if (!drivers.length) explanation = "All three indicators meet the 75% On Track target.";
  else {
    const worst = drivers.filter((d) => d.status === overall);
    explanation = `Classified ${overall} because ${worst
      .map((d) => `${d.label.toLowerCase()} is ${fmtPct(d.value)}`)
      .join(" and ")} (${RISK_BANDS[overall as RiskStatus]} band). Total gap to target across indicators: ${fmtPp(gapScore)}.`;
  }
  if (smallSample) explanation += ` Small sample: only ${m.totalSchools} school(s) — interpret with caution.`;
  return { overallStatus: overall, indicators, gapScore, priority, explanation, smallSample };
}

/** Rank by priority level, then by total gap score, then by school count (larger first). */
export function rankByPriority<T extends { risk: RiskAssessment; metrics: ProgramMetrics }>(items: T[]): T[] {
  const lvl = (p: PriorityLevel) => Number(p.slice(1));
  return [...items].sort(
    (a, b) =>
      lvl(a.risk.priority) - lvl(b.risk.priority) ||
      b.risk.gapScore - a.risk.gapScore ||
      b.metrics.totalSchools - a.metrics.totalSchools,
  );
}
