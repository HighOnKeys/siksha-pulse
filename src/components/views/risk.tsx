"use client";

import { useMemo, useState } from "react";
import { PageHeader, Section, Notice } from "@/components/kit/section";
import { ErrorState, InlineLoading, PageSkeleton } from "@/components/kit/states";
import { FilterBar } from "@/components/kit/filter-bar";
import { DataTable, type Column } from "@/components/kit/data-table";
import { PriorityBadge, StatusBadge } from "@/components/kit/status";
import { NativeSelect } from "@/components/kit/native-select";
import { RiskPanel } from "./program";
import { PpChange } from "./shared";
import { useApi } from "@/lib/client/use-api";
import { useCanonicalFilters, useFilters } from "@/lib/client/use-filters";
import { FOLLOW_UPS, INDICATORS, RISK_BANDS, RISK_THRESHOLDS, SMALL_SAMPLE_SCHOOLS } from "@/lib/config/risk";
import { fmtPct, fmtPp } from "@/lib/format";
import type { GeoRow, ProgramView } from "@/lib/services/program";
import type { IndicatorKey, RiskStatus } from "@/lib/types";

const priorityColumns: Column<GeoRow>[] = [
  { key: "priority", header: "Priority", cell: (r) => <PriorityBadge priority={r.priority} withLabel />, value: (r) => Number(r.priority.slice(1)) * 1000 - r.gapScore },
  { key: "name", header: "Geography", cell: (r) => <div className="font-medium whitespace-nowrap">{r.level === "block" ? `${r.district} › ${r.shortName}` : r.name}{r.smallSample ? <span className="ml-1 text-[11px] font-normal text-amber-700">small sample</span> : null}</div>, value: (r) => r.name },
  { key: "schools", header: "Schools", cell: (r) => r.schools, value: (r) => r.schools, align: "right" },
  { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} />, value: (r) => r.status },
  { key: "gap", header: "Total gap", cell: (r) => fmtPp(r.gapScore), value: (r) => r.gapScore, align: "right" },
  { key: "why", header: "Explanation & follow-up", cell: (r) => <div className="max-w-xl text-xs leading-relaxed"><p>{r.explanation}</p>{r.followUps[0] ? <p className="mt-1 text-muted-foreground">→ {r.followUps[0]}</p> : null}</div>, sortable: false },
];

const RISK_KEYS = ["month", "district", "grade", "subject"] as const;
const RISK_URL_KEYS = ["month", "district", "block", "grade", "subject"] as const;

export function RiskViewClient() {
  const { query } = useFilters(RISK_KEYS);
  const { data, error, loading, reload } = useApi<ProgramView>(`/api/program?${query}`);
  const view = data;
  // Block is not a Risk-page filter: canonicalisation removes a stray ?block= from the URL.
  useCanonicalFilters(loading || error || !view ? undefined : { ...view.filters, block: undefined }, RISK_URL_KEYS);
  const [level, setLevel] = useState<"district" | "block">("district");
  const [statusFilter, setStatusFilter] = useState("");
  const [moverIndicator, setMoverIndicator] = useState<IndicatorKey>("attendance");

  const rows = useMemo(() => {
    if (!view) return [];
    const base = level === "district" ? view.districts : view.filters.district ? view.blocks.filter((b) => b.district === view.filters.district) : view.blocks;
    return statusFilter ? base.filter((r) => r.status === statusFilter) : base;
  }, [view, level, statusFilter]);

  const movers = useMemo(() => {
    if (!view) return { up: [], down: [] };
    const key = moverIndicator === "participation" ? "participationChangePp" : moverIndicator === "evidence" ? "evidenceChangePp" : "attendanceChangePp";
    const elig = view.districts.filter((d) => d.schools >= SMALL_SAMPLE_SCHOOLS && d[key] !== null);
    const sorted = [...elig].sort((a, b) => (b[key] as number) - (a[key] as number));
    return { up: sorted.slice(0, 5).map((d) => ({ d, v: d[key] as number })), down: sorted.slice(-5).reverse().map((d) => ({ d, v: d[key] as number })) };
  }, [view, moverIndicator]);

  // Never show the previous scope's data under a new filter selection.
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!view) return <PageSkeleton />;

  return (
    <div>
      <PageHeader
        title="Risk & Gap Engine"
        description="Code-based classification of every indicator and geography. No AI is involved: thresholds live in one configuration file and every status carries its value, threshold, gap and suggested follow-up."
        actions={loading ? <InlineLoading /> : null}
      />
      <FilterBar months={view.options.months} districts={view.options.districts} blocks={view.options.blocks} activeMonth={view.filters.month} show={["month", "district", "grade", "subject"]} />
      <div className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-5">
          <Section className="lg:col-span-2" title="Threshold configuration" description="src/lib/config/risk.ts — applied to rates without rounding">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="py-1.5 text-left font-medium">Status</th>
                  <th className="py-1.5 text-left font-medium">Band</th>
                  <th className="py-1.5 text-right font-medium">Priority</th>
                </tr>
              </thead>
              <tbody>
                {(["On Track", "Behind", "At Risk", "Critical"] as RiskStatus[]).map((s, i) => (
                  <tr key={s} className="border-b last:border-0">
                    <td className="py-1.5"><StatusBadge status={s} /></td>
                    <td className="py-1.5 tabular">{RISK_BANDS[s]}</td>
                    <td className="py-1.5 text-right"><PriorityBadge priority={(["P4", "P3", "P2", "P1"] as const)[i]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
              <li>Target (On Track floor): {fmtPct(RISK_THRESHOLDS.onTrack, 0)}. Gap = percentage points below target.</li>
              <li>Geography status = worst of participation, evidence and attendance. Ranking: priority → total gap → school count.</li>
              <li>Geographies with fewer than {SMALL_SAMPLE_SCHOOLS} schools are flagged as small samples, not excluded.</li>
              <li>Missing denominators produce “No Data” — never 0%.</li>
            </ul>
          </Section>
          <Section className="lg:col-span-3" title={`Indicator gaps — ${view.scopeLabel}`}>
            <RiskPanel view={view} />
          </Section>
        </div>

        <Section
          title="Priority ranking"
          description="Who needs follow-up first, and why"
          actions={
            <>
              <NativeSelect label="Level" hideLabel className="w-32" value={level} onChange={(v) => setLevel(v as "district" | "block")} options={[{ value: "district", label: "Districts" }, { value: "block", label: "Blocks" }]} />
              <NativeSelect label="Status" hideLabel className="w-36" value={statusFilter} placeholder="All statuses" onChange={setStatusFilter} options={["Critical", "At Risk", "Behind", "On Track"].map((s) => ({ value: s, label: s }))} />
            </>
          }
        >
          <DataTable testId="priority-table" rows={rows} columns={priorityColumns} rowKey={(r) => r.key} searchText={(r) => `${r.name} ${r.district}`} searchPlaceholder="Search geographies" exportName={`priority_${level}s_${view.filters.month}`} pageSize={12} />
        </Section>

        <div className="grid gap-4 lg:grid-cols-2">
          <Section
            title="Month-over-month movers"
            description={view.previousMonth ? `Districts with ≥ ${SMALL_SAMPLE_SCHOOLS} schools · change vs previous month in percentage points` : "No previous month for comparison"}
            actions={<NativeSelect label="Indicator" hideLabel className="w-44" value={moverIndicator} onChange={(v) => setMoverIndicator(v as IndicatorKey)} options={(Object.keys(INDICATORS) as IndicatorKey[]).map((k) => ({ value: k, label: INDICATORS[k].label }))} />}
          >
            {view.previousMonth ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {(["up", "down"] as const).map((dir) => (
                  <div key={dir}>
                    <h3 className="mb-2 text-xs font-medium text-muted-foreground">{dir === "up" ? "Largest improvements" : "Weakest movement"}</h3>
                    <ul className="space-y-1.5 text-sm">
                      {movers[dir].map(({ d, v }) => (
                        <li key={d.key} className="flex items-center justify-between gap-2">
                          <span>{d.name}</span>
                          <PpChange v={v} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">July 2025 is the first reporting month.</p>
            )}
          </Section>
          <Section title="Follow-up playbook" description="Deterministic suggestions by indicator and status (editable in config)">
            <div className="space-y-3 text-xs">
              {(Object.keys(FOLLOW_UPS) as IndicatorKey[]).map((k) => (
                <div key={k}>
                  <p className="mb-1 font-medium text-foreground">{INDICATORS[k].label}</p>
                  <ul className="space-y-1 text-muted-foreground">
                    {(["Critical", "At Risk", "Behind"] as RiskStatus[]).map((s) => (
                      <li key={s} className="flex gap-2">
                        <StatusBadge status={s} compact />
                        <span>{FOLLOW_UPS[k][s]}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Section>
        </div>
        <Notice>Risk classifications are computed in code from the same weighted metrics shown on every page. The AI layer (when enabled) can only describe these results; it cannot change them.</Notice>
      </div>
    </div>
  );
}
