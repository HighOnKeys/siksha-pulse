"use client";

import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader, Section, Notice } from "@/components/kit/section";
import { ErrorState, EmptyState, InlineLoading, PageSkeleton } from "@/components/kit/states";
import { FilterBar } from "@/components/kit/filter-bar";
import { DataTable, type Column } from "@/components/kit/data-table";
import { StatusBadge } from "@/components/kit/status";
import { RateTrendChart, GeoBarChart } from "@/components/charts/charts";
import { InsightList, KpiRow } from "./shared";
import { geoColumns } from "./geo-columns";
import { useApi } from "@/lib/client/use-api";
import { useCanonicalFilters, useFilters } from "@/lib/client/use-filters";
import { fmtInt, fmtPct, fmtPp, shortBlock } from "@/lib/format";
import type { ProgramView, SchoolRow } from "@/lib/services/program";
import type { GradeMetrics, SubjectMetrics } from "@/lib/types";

export function RiskPanel({ view }: { view: ProgramView }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={view.risk.overallStatus} />
        <p className="text-sm text-foreground">{view.risk.explanation}</p>
      </div>
      <ul className="space-y-2.5">
        {view.risk.indicators.map((i) => (
          <li key={i.indicator} className="rounded-md border p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">{i.label}</span>
              <span className="flex items-center gap-2 text-xs tabular">
                <span className="font-semibold">{fmtPct(i.value)}</span>
                <span className="text-muted-foreground">gap {i.gapToTarget === null ? "—" : fmtPp(i.gapToTarget)}</span>
                <StatusBadge status={i.status} />
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{i.explanation}</p>
            {i.status !== "On Track" ? <p className="mt-1 text-xs leading-relaxed"><span className="font-medium">Suggested follow-up:</span> {i.followUp}</p> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

const schoolColumns: Column<SchoolRow>[] = [
  { key: "code", header: "School code", cell: (r) => <span className="font-mono text-xs">{r.schoolCode}</span>, value: (r) => r.schoolCode },
  { key: "name", header: "School", cell: (r) => r.schoolName, value: (r) => r.schoolName },
  { key: "block", header: "Block", cell: (r) => <span className="whitespace-nowrap">{shortBlock(r.block)}</span>, value: (r) => r.block },
  { key: "pbl", header: "PBL", cell: (r) => (r.pblConducted ? "Yes" : <span className="text-[#a11d1e]">No</span>), value: (r) => (r.pblConducted ? "Yes" : "No") },
  { key: "ev", header: "Evidence", cell: (r) => (r.pblConducted ? (r.evidenceSubmitted ? "Yes" : <span className="text-[#9a3b12]">No</span>) : "—"), value: (r) => (r.pblConducted ? (r.evidenceSubmitted ? "Yes" : "No") : "N/A") },
  { key: "classes", header: "Declared classes / subject", cell: (r) => <span className="text-xs whitespace-nowrap text-muted-foreground">{r.classesRaw} · {r.subjectRaw}{r.declarationMismatch ? <span className="ml-1 text-amber-700" title="Attendance recorded for an undeclared grade/subject">⚑</span> : null}</span>, value: (r) => `${r.classesRaw} / ${r.subjectRaw}` },
  { key: "enr", header: "Enrollment", cell: (r) => (r.enrollmentOutlier ? <span className="font-medium text-amber-800" title="Class enrollment outlier: above 20× the program median for that class">⚑ {fmtInt(r.enrollment)}</span> : fmtInt(r.enrollment)), value: (r) => r.enrollment, align: "right" },
  { key: "att", header: "Attendance", cell: (r) => fmtInt(r.attendance), value: (r) => r.attendance, align: "right" },
  { key: "rate", header: "Rate", cell: (r) => fmtPct(r.attendanceRate), value: (r) => r.attendanceRate, align: "right" },
  { key: "risk", header: "Attendance band", cell: (r) => <StatusBadge status={r.riskStatus} />, value: (r) => r.riskStatus },
  { key: "src", header: "Source", cell: (r) => <span className="text-[11px] whitespace-nowrap text-muted-foreground">{r.source}</span>, value: (r) => r.source },
];

function BreakdownTable<T extends GradeMetrics | SubjectMetrics>({ rows, label }: { rows: T[]; label: (r: T) => string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b">
            <th className="py-2 text-left font-medium">Scope</th>
            <th className="py-2 text-right font-medium">Enrollment</th>
            <th className="py-2 text-right font-medium">Seat-sessions</th>
            <th className="py-2 text-right font-medium">Attendance</th>
            <th className="py-2 text-right font-medium">Rate</th>
            <th className="py-2 pl-3 text-left font-medium">Status</th>
            <th className="py-2 text-right font-medium">Declared by conducting schools</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={label(r)} className="border-b last:border-0">
              <td className="py-2 font-medium">{label(r)}</td>
              <td className="py-2 text-right tabular">{fmtInt(r.enrollment)}</td>
              <td className="py-2 text-right tabular">{fmtInt(r.seatSessions)}</td>
              <td className="py-2 text-right tabular">{fmtInt(r.attendance)}</td>
              <td className="py-2 text-right font-medium tabular">{fmtPct(r.attendanceRate)}</td>
              <td className="py-2 pl-3"><StatusBadge status={r.status} /></td>
              <td className="py-2 text-right tabular">
                {fmtPct(r.declaredCoverage.value)} <span className="text-xs text-muted-foreground">({fmtInt(r.declaredCoverage.numerator)}/{fmtInt(r.declaredCoverage.denominator)})</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ProgramViewClient() {
  const { filters, setFilters, query } = useFilters();
  const { data, error, loading, reload } = useApi<ProgramView>(`/api/program?${query}`);
  const view = data;
  useCanonicalFilters(loading || error || !view ? undefined : view.filters);
  const [tab, setTab] = useState<string>(() => (filters.block ? "schools" : filters.district ? "blocks" : "districts"));

  // Drill-down: selecting a district shows its blocks; selecting a block shows its schools.
  const drillKey = `${filters.district ?? ""}|${filters.block ?? ""}`;
  const [prevDrill, setPrevDrill] = useState(drillKey);
  if (prevDrill !== drillKey) {
    setPrevDrill(drillKey);
    if (filters.block) setTab("schools");
    else if (filters.district) setTab("blocks");
  }

  const blockRows = useMemo(() => {
    if (!view) return [];
    return view.filters.district ? view.blocks.filter((b) => b.district === view.filters.district).map((b, i) => ({ ...b, rank: i + 1 })) : view.blocks;
  }, [view]);

  // Never show the previous scope's data under a new filter selection.
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!view) return <PageSkeleton />;
  const f = view.filters;
  const scoped = !!(f.grade || f.subject);

  return (
    <div>
      <PageHeader
        title="Program Intelligence"
        eyebrow={
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1">
            <button className="hover:underline" onClick={() => setFilters({ district: undefined, block: undefined })}>All districts</button>
            {f.district ? (
              <>
                <ChevronRight className="size-3" />
                <button className="hover:underline" onClick={() => setFilters({ block: undefined }, { keepOthers: true })}>{f.district}</button>
              </>
            ) : null}
            {f.block ? (
              <>
                <ChevronRight className="size-3" />
                <span className="text-foreground">{shortBlock(f.block)}</span>
              </>
            ) : null}
          </nav>
        }
        description={<>Scope: <span className="font-medium text-foreground" data-testid="scope-label">{view.scopeLabel}</span>. All metrics, rankings and risk explanations recalculate from school records for the selected filters.</>}
        actions={loading ? <InlineLoading /> : null}
      />
      <FilterBar months={view.options.months} districts={view.options.districts} blocks={view.options.blocks} activeMonth={f.month} />
      <div className="space-y-4">
        {scoped ? (
          <Notice>
            Grade/subject filters rescope <strong>enrollment and attendance</strong> — including the school table and each school&apos;s attendance band — to the selected class and subject sessions (denominator = enrollment × subjects in scope). Participation and evidence are recorded once per school, so they are not grade- or subject-specific.
          </Notice>
        ) : null}
        {view.dataQuality.outliers.length ? (
          <Notice tone="warning" className="flex gap-2">
            <span data-testid="outlier-notice">
              <strong>Data-quality flag:</strong> {view.dataQuality.outliers.length} class enrollment{view.dataQuality.outliers.length > 1 ? "s in this scope exceed" : " in this scope exceeds"} 20× the program median (
              {view.dataQuality.outliers.map((o) => `${o.schoolCode} Class ${o.grade}: ${fmtInt(o.enrollment)} vs median ${fmtInt(o.median)}`).join("; ")}). Figures are shown as reported. Attendance excluding the affected school{view.dataQuality.outliers.length > 1 ? "s" : ""}: <strong>{fmtPct(view.dataQuality.attendanceExcludingOutliers?.value ?? null)}</strong>
              {view.dataQuality.statusExcludingOutliers ? <> (overall {view.dataQuality.statusExcludingOutliers} vs {view.risk.overallStatus} as reported)</> : null}.
            </span>
          </Notice>
        ) : null}
        <KpiRow view={view} />
        <div className="grid gap-4 lg:grid-cols-5">
          <Section className="lg:col-span-3" title="Trend for this scope" description="Same filters applied to every month">
            <RateTrendChart data={view.trend} />
          </Section>
          <Section className="lg:col-span-2" title="Risk assessment" description="Deterministic engine · thresholds 75 / 60 / 35%">
            <RiskPanel view={view} />
          </Section>
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
          <div className="no-print -mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList className="no-print">
            <TabsTrigger value="districts">Districts ({view.districts.length})</TabsTrigger>
            <TabsTrigger value="blocks">Blocks ({blockRows.length})</TabsTrigger>
            <TabsTrigger value="grades">Grade &amp; subject</TabsTrigger>
            <TabsTrigger value="schools">Schools{view.schools.length ? ` (${view.schools.length})` : ""}</TabsTrigger>
          </TabsList>
          </div>

          <TabsContent value="districts">
            <Section title="District performance" description="Ranked by priority, then total gap to target. Click a district to drill into its blocks.">
              <DataTable
                testId="district-table"
                rows={view.districts}
                columns={geoColumns("district")}
                rowKey={(r) => r.key}
                searchText={(r) => r.name}
                searchPlaceholder="Search districts"
                onRowClick={(r) => setFilters({ district: r.name })}
                exportName={`districts_${f.month}`}
                pageSize={40}
                rowClassName={(r) => (r.name === f.district ? "bg-accent/60" : undefined)}
                caption="District performance table"
              />
            </Section>
          </TabsContent>

          <TabsContent value="blocks">
            <div className="grid gap-4 2xl:grid-cols-5">
              <Section className="2xl:col-span-3" title={f.district ? `Blocks in ${f.district}` : "All blocks"} description="Click a block to see its school records.">
                <DataTable
                  testId="block-table"
                  rows={blockRows}
                  columns={geoColumns("block", { showDistrict: !f.district })}
                  rowKey={(r) => r.key}
                  searchText={(r) => `${r.name} ${r.district}`}
                  searchPlaceholder="Search blocks"
                  onRowClick={(r) => setFilters({ district: r.district, block: r.name }, { keepOthers: true })}
                  exportName={`blocks_${f.month}${f.district ? `_${f.district.replace(/\s/g, "")}` : ""}`}
                  pageSize={20}
                  rowClassName={(r) => (r.name === f.block ? "bg-accent/60" : undefined)}
                />
              </Section>
              <Section className="2xl:col-span-2" title="Block attendance comparison" description={f.district ? "Bar color = attendance status" : "Select a district to compare its blocks"}>
                {f.district ? (
                  <GeoBarChart
                    rows={blockRows.map((b) => ({ name: b.shortName, value: b.attendance, status: b.indicatorStatus.attendance, schools: b.schools })).sort((a, b) => (a.value ?? 0) - (b.value ?? 0))}
                    metricLabel="Attendance rate"
                  />
                ) : (
                  <EmptyState title="No district selected" detail="Choose a district in the filter bar or click a district row to compare its blocks." />
                )}
              </Section>
            </div>
          </TabsContent>

          <TabsContent value="grades">
            <div className="grid gap-4 lg:grid-cols-2">
              <Section title="Attendance by grade" description={`Subjects in scope: ${view.metrics.scope.subjects.join(" + ")}`}>
                <BreakdownTable rows={view.grades} label={(r) => `Class ${r.grade}`} />
              </Section>
              <Section title="Attendance by subject" description={`Grades in scope: ${view.metrics.scope.grades.join(", ")}`}>
                <BreakdownTable rows={view.subjects} label={(r) => (r.subject === "math" ? "Math" : "Science")} />
              </Section>
            </div>
            <Notice className="mt-3" tone="warning">
              Data note: attendance is recorded for every grade × subject session even where a school declared it ran PBL only in some classes or subjects. SikshaPulse uses the session attendance as reported (consistent with the supplied derived totals) and shows declared coverage separately. See Data &amp; Methodology.
            </Notice>
          </TabsContent>

          <TabsContent value="schools">
            <Section title="School records" description="Source-level records with file and row references">
              {view.schools.length ? (
                <DataTable testId="school-table" rows={view.schools} columns={schoolColumns} rowKey={(r) => r.id} searchText={(r) => `${r.schoolCode} ${r.schoolName} ${r.block}`} searchPlaceholder="Search schools" exportName={`schools_${f.month}`} pageSize={25} />
              ) : (
                <EmptyState title="Select a district or block" detail="School-level records are shown once the scope is narrowed to a district or block, to keep the view readable." />
              )}
            </Section>
          </TabsContent>
        </Tabs>

        <Section title="Insights for this scope">
          <InsightList insights={view.insights} />
        </Section>
        <p className="text-[11px] text-muted-foreground">
          Totals: {fmtInt(view.metrics.totalSchools)} schools · {fmtInt(view.metrics.participatingSchools)} conducting PBL · {fmtInt(view.metrics.evidenceSchools)} with evidence · attendance {fmtInt(view.metrics.totalAttendance)} / {fmtInt(view.metrics.attendanceSeatSessions)} seat-sessions.
        </p>
      </div>
    </div>
  );
}
