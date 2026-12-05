"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader, Section, Notice } from "@/components/kit/section";
import { ErrorState, InlineLoading, PageSkeleton } from "@/components/kit/states";
import { NativeSelect } from "@/components/kit/native-select";
import { CountBarChart, GeoBarChart, RateTrendChart, StatusDistribution } from "@/components/charts/charts";
import { CompactGeoList, InsightList, KpiRow, MonthComparisonTable } from "./shared";
import { useApi } from "@/lib/client/use-api";
import { useFilters } from "@/lib/client/use-filters";
import { SMALL_SAMPLE_SCHOOLS } from "@/lib/config/risk";
import { monthLabel } from "@/lib/format";
import type { ProgramView } from "@/lib/services/program";

const METRICS = [
  { value: "attendance", label: "Attendance rate" },
  { value: "evidence", label: "Evidence submission" },
  { value: "participation", label: "Participation" },
] as const;

export function OverviewView() {
  const { filters, setFilters } = useFilters(["month"]);
  const router = useRouter();
  const q = filters.month ? `?month=${filters.month}` : "";
  const { data, error, loading, reload } = useApi<ProgramView>(`/api/program${q}`);
  const view = data;
  const [metric, setMetric] = useState<(typeof METRICS)[number]["value"]>("attendance");

  const derived = useMemo(() => {
    if (!view) return null;
    const count = (rows: { status: string }[]) => rows.reduce<Record<string, number>>((acc, r) => ((acc[r.status] = (acc[r.status] ?? 0) + 1), acc), {});
    const eligible = view.districts.filter((d) => d.schools >= SMALL_SAMPLE_SCHOOLS);
    const byGap = [...eligible].sort((a, b) => a.gapScore - b.gapScore);
    return {
      districtStatus: count(view.districts),
      blockStatus: count(view.blocks),
      best: byGap.slice(0, 5),
      worst: [...byGap].reverse().slice(0, 5),
      priorityBlocks: view.blocks.filter((b) => b.schools >= 3).slice(0, 6),
      bars: [...view.districts]
        .map((d) => ({ name: d.name, value: d[metric], status: d.indicatorStatus[metric], schools: d.schools }))
        .sort((a, b) => (a.value ?? 0) - (b.value ?? 0)),
    };
  }, [view, metric]);

  // Never show the previous scope's data under a new filter selection.
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!view || !derived) return <PageSkeleton />;
  const month = view.filters.month;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Executive Overview"
        description={`Program-wide PBL implementation for ${monthLabel(month)}, compared with earlier months. Every figure is computed from the three monthly school-response files.`}
        actions={
          <>
            {loading ? <InlineLoading /> : null}
            <NativeSelect label="Reporting month" testId="overview-month" className="w-44" value={month} onChange={(v) => setFilters({ month: v })} options={view.options.months.map((m) => ({ value: m, label: monthLabel(m) }))} />
          </>
        }
      />
      <KpiRow view={view} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Section className="lg:col-span-2" title="Implementation trend" description="Participation, evidence submission and attendance rates by month (weighted program totals).">
          <RateTrendChart data={view.trend} height={330} />
        </Section>
        <Section title="Key insights" description="Deterministic, rule-based observations · full list on Program Intelligence">
          <InsightList insights={view.insights} limit={5} />
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Schools implementing and submitting evidence" description="Counts by month">
          <CountBarChart
            ariaLabel="Participating schools and schools with evidence by month"
            data={view.trend}
            bars={[
              { key: "participatingSchools", label: "Schools conducting PBL", color: "var(--series-participation)" },
              { key: "evidenceSchools", label: "Schools with evidence", color: "var(--series-evidence)" },
            ]}
          />
        </Section>
        <Section title="Total PBL session attendance" description="Σ average attendance across Science and Math sessions, Classes 6–8">
          <CountBarChart ariaLabel="Total attendance by month" data={view.trend} bars={[{ key: "totalAttendance", label: "Total attendance", color: "var(--series-attendance)" }]} />
        </Section>
      </div>

      <Section title="Month-over-month comparison" description="July, August and September 2025">
        <MonthComparisonTable trend={view.trend} />
      </Section>

      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="Risk distribution" description="Overall status = worst of the three indicators" className="lg:col-span-1">
          <div className="space-y-5">
            <div>
              <h3 className="mb-2 text-xs font-medium text-muted-foreground">Districts ({view.districts.length})</h3>
              <StatusDistribution counts={derived.districtStatus} unit="districts" />
            </div>
            <div>
              <h3 className="mb-2 text-xs font-medium text-muted-foreground">Blocks ({view.blocks.length})</h3>
              <StatusDistribution counts={derived.blockStatus} unit="blocks" />
            </div>
            <div>
              <h3 className="mb-2 text-xs font-medium text-muted-foreground">Schools by attendance status (as supplied)</h3>
              <StatusDistribution counts={view.metrics.schoolRiskDistribution} unit="schools" />
            </div>
          </div>
        </Section>
        <Section title="Highest-performing districts" description={`Smallest total gap to target · ≥ ${SMALL_SAMPLE_SCHOOLS} schools`}>
          <CompactGeoList rows={derived.best} hrefFor={(r) => `/program?month=${month}&district=${encodeURIComponent(r.name)}`} />
        </Section>
        <Section title="Lowest-performing districts" description={`Largest total gap to target · ≥ ${SMALL_SAMPLE_SCHOOLS} schools`}>
          <CompactGeoList rows={derived.worst} hrefFor={(r) => `/program?month=${month}&district=${encodeURIComponent(r.name)}`} />
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Section
          className="lg:col-span-3"
          title="District performance comparison"
          description="Bar color shows the status of the plotted indicator. Click a bar to drill into that district."
          actions={<NativeSelect label="Indicator" hideLabel className="w-48" value={metric} onChange={(v) => setMetric(v as typeof metric)} options={METRICS.map((m) => ({ value: m.value, label: m.label }))} />}
        >
          <GeoBarChart rows={derived.bars} metricLabel={METRICS.find((m) => m.value === metric)!.label} onSelect={(name) => router.push(`/program?month=${month}&district=${encodeURIComponent(name)}`)} />
        </Section>
        <Section className="lg:col-span-2" title="Priority intervention areas" description="Top Critical blocks (≥ 3 schools), ranked by priority then gap">
          <CompactGeoList rows={derived.priorityBlocks} hrefFor={(r) => `/program?month=${month}&district=${encodeURIComponent(r.district)}&block=${encodeURIComponent(r.name)}`} />
          <Notice className="mt-3">Districts with fewer than {SMALL_SAMPLE_SCHOOLS} schools are flagged as small samples; their rates can swing sharply between months.</Notice>
        </Section>
      </div>
    </div>
  );
}
