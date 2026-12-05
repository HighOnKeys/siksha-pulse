"use client";

import Link from "next/link";
import { AlertOctagon, AlertTriangle, CheckCircle2, Info, TrendingUp } from "lucide-react";
import { KpiCard } from "@/components/kit/kpi";
import { PriorityBadge, StatusBadge } from "@/components/kit/status";
import { INDICATORS } from "@/lib/config/risk";
import { fmtInt, fmtPct, fmtPp, monthLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ProgramView, GeoRow } from "@/lib/services/program";
import type { ProgramInsight } from "@/lib/types";

export function KpiRow({ view }: { view: ProgramView }) {
  const m = view.metrics;
  const c = view.comparison;
  const ind = Object.fromEntries(view.risk.indicators.map((i) => [i.indicator, i]));
  const scoped = m.scope.grades.length < 3 || m.scope.subjects.length < 2;
  const pm = view.previousMonth;
  return (
    <div className="space-y-3" data-testid="kpi-row">
      <div role="group" aria-label="Implementation indicators against the 75% target" className="grid gap-3 md:grid-cols-3">
        <KpiCard emphasis testId="kpi-participation" label="Participation rate" value={fmtPct(m.participation.value)} meter={m.participation.value} status={ind.participation.status} sub={`${fmtInt(m.participation.numerator)} of ${fmtInt(m.participation.denominator)} schools conducted PBL`} change={c.participation} previousMonth={pm} definition={`${INDICATORS.participation.numerator} ÷ ${INDICATORS.participation.denominator}. School-level indicator — not scoped by grade/subject filters.`} />
        <KpiCard emphasis testId="kpi-evidence" label="Evidence submission" value={fmtPct(m.evidence.value)} meter={m.evidence.value} status={ind.evidence.status} sub={`${fmtInt(m.evidence.numerator)} of ${fmtInt(m.evidence.denominator)} conducting schools submitted`} change={c.evidence} previousMonth={pm} definition={`${INDICATORS.evidence.numerator} ÷ ${INDICATORS.evidence.denominator}. School-level indicator — not scoped by grade/subject filters.`} />
        <KpiCard emphasis testId="kpi-attendance" label="Attendance rate" value={fmtPct(m.attendance.value)} meter={m.attendance.value} status={ind.attendance.status} sub={`${fmtInt(m.totalAttendance)} of ${fmtInt(m.attendanceSeatSessions)} enrolled seat-sessions`} change={c.attendance} previousMonth={pm} definition={`${INDICATORS.attendance.numerator} ÷ ${INDICATORS.attendance.denominator}. Unfiltered this equals total attendance ÷ (2 × total enrollment). Among PBL-conducting schools only: ${fmtPct(m.attendanceAmongConducting.value)}.`} />
      </div>
      <div role="group" aria-label="Coverage and volume" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard testId="kpi-total-schools" label="Total schools" value={fmtInt(m.totalSchools)} sub="Responding schools in scope" definition="Distinct synthetic school codes with a response for the month in the selected geography." />
        <KpiCard testId="kpi-participating" label="Participating schools" value={fmtInt(m.participatingSchools)} sub={`${fmtInt(m.totalSchools - m.participatingSchools)} did not conduct PBL`} change={c.participatingSchools} previousMonth={pm} definition="Schools answering Yes to “Was the PBL project conducted in your school this month?”" />
        <KpiCard testId="kpi-enrollment" label={scoped ? "Enrollment (in scope)" : "Total enrollment"} value={fmtInt(m.totalEnrollment)} sub={scoped ? `Classes ${m.scope.grades.join(", ")}` : "Classes 6–8, all sections"} definition="Σ class enrollment for the grades in scope (includes schools that did not conduct PBL)." />
        <KpiCard testId="kpi-attendance-total" label={scoped ? "Attendance (in scope)" : "Total attendance"} value={fmtInt(m.totalAttendance)} sub={`${m.scope.subjects.map((s) => (s === "math" ? "Math" : "Science")).join(" + ")} sessions`} change={c.totalAttendance} previousMonth={pm} definition="Σ average attendance across the PBL sessions in scope (each grade × subject session)." />
      </div>
    </div>
  );
}

const INSIGHT_ICON = { positive: CheckCircle2, neutral: Info, warning: AlertTriangle, critical: AlertOctagon } as const;
const INSIGHT_TONE = { positive: "text-[#0b6b1c]", neutral: "text-slate-500", warning: "text-[#9a6b00]", critical: "text-[#a11d1e]" } as const;

export function InsightList({ insights, limit }: { insights: ProgramInsight[]; limit?: number }) {
  const list = limit ? insights.slice(0, limit) : insights;
  if (!list.length) return <p className="text-sm text-muted-foreground">No insights for this scope.</p>;
  return (
    <ul className="divide-y">
      {list.map((i) => {
        const Icon = INSIGHT_ICON[i.severity];
        return (
          <li key={i.id} className="flex gap-3 py-2.5 first:pt-0 last:pb-0">
            <Icon className={cn("mt-0.5 size-4 shrink-0", INSIGHT_TONE[i.severity])} aria-hidden />
            <div className="min-w-0">
              <p className="text-sm font-medium">{i.title}</p>
              <p className="text-xs leading-relaxed text-muted-foreground">{i.detail}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function PpChange({ v }: { v: number | null }) {
  if (v === null) return <span className="text-muted-foreground">—</span>;
  return <span className={cn("whitespace-nowrap tabular", v > 0.05 ? "text-[#0b6b1c]" : v < -0.05 ? "text-[#a11d1e]" : "text-muted-foreground")}>{fmtPp(v, 1, true)}</span>;
}

export function CompactGeoList({ rows, hrefFor, metric = "gap" }: { rows: GeoRow[]; hrefFor?: (r: GeoRow) => string; metric?: "gap" | "attendance" }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">None in this scope.</p>;
  return (
    <ol className="divide-y text-sm">
      {rows.map((r, i) => (
        <li key={r.key} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
          <span className="w-4 text-xs text-muted-foreground tabular">{i + 1}</span>
          <div className="min-w-0 flex-1">
            {hrefFor ? (
              <Link href={hrefFor(r)} className="font-medium hover:underline">
                {r.level === "block" ? `${r.district} › ${r.shortName}` : r.name}
              </Link>
            ) : (
              <span className="font-medium">{r.name}</span>
            )}
            <div className="text-xs text-muted-foreground tabular">
              {r.schools} schools · P {fmtPct(r.participation)} · E {fmtPct(r.evidence)} · A {fmtPct(r.attendance)}
              {r.smallSample ? " · small sample" : ""}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <StatusBadge status={r.status} />
            {metric === "gap" ? <span className="text-[11px] text-muted-foreground tabular">gap {fmtPp(r.gapScore, 0)}</span> : null}
          </div>
          <PriorityBadge priority={r.priority} />
        </li>
      ))}
    </ol>
  );
}

export function MonthComparisonTable({ trend }: { trend: ProgramView["trend"] }) {
  const rows = [
    { key: "participation", label: "Participation rate", kind: "rate" as const },
    { key: "evidence", label: "Evidence submission rate", kind: "rate" as const },
    { key: "attendance", label: "Attendance rate", kind: "rate" as const },
    { key: "participatingSchools", label: "Participating schools", kind: "count" as const },
    { key: "evidenceSchools", label: "Schools with evidence", kind: "count" as const },
    { key: "totalAttendance", label: "Total attendance", kind: "count" as const },
  ];
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b">
            <th className="py-2 pr-3 text-left font-medium">Metric</th>
            {trend.map((t) => (
              <th key={t.month} className="px-2 py-2 text-right font-medium">
                {monthLabel(t.month, true)}
              </th>
            ))}
            <th className="px-2 py-2 text-right font-medium">Δ first → last</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const vals = trend.map((t) => t[r.key as keyof typeof t] as number | null);
            const first = vals[0],
              last = vals[vals.length - 1];
            const delta = first !== null && last !== null ? (r.kind === "rate" ? (last - first) * 100 : last - first) : null;
            const rel = first && last !== null ? ((last - first) / first) * 100 : null;
            return (
              <tr key={r.key} className="border-b last:border-0">
                <td className="py-2 pr-3">{r.label}</td>
                {vals.map((v, i) => (
                  <td key={i} className="px-2 py-2 text-right tabular">
                    {r.kind === "rate" ? fmtPct(v) : fmtInt(v)}
                  </td>
                ))}
                <td className="px-2 py-2 text-right text-xs tabular">
                  {r.kind === "rate" ? <PpChange v={delta} /> : <span>{delta === null ? "—" : `${delta > 0 ? "+" : ""}${fmtInt(delta)}`}</span>}
                  <span className="ml-1 text-muted-foreground">{rel === null ? "" : `(${rel > 0 ? "+" : ""}${rel.toFixed(1)}% rel.)`}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-muted-foreground">
        <TrendingUp className="mr-1 inline size-3" aria-hidden />
        pp = percentage-point difference between rates; “rel.” = relative change (difference ÷ starting value). Comparisons are descriptive, not causal.
      </p>
    </div>
  );
}
