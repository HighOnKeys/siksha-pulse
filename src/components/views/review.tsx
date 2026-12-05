"use client";

import { useState } from "react";
import { Copy, FileJson, Printer, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PageHeader, Section, Notice } from "@/components/kit/section";
import { ErrorState, InlineLoading, PageSkeleton } from "@/components/kit/states";
import { FilterBar } from "@/components/kit/filter-bar";
import { DataTable, downloadText, type Column } from "@/components/kit/data-table";
import { PriorityBadge, StatusBadge } from "@/components/kit/status";
import { ReportView } from "@/components/report/report-view";
import { InsightList } from "./shared";
import { postJson, useApi } from "@/lib/client/use-api";
import { useCanonicalFilters, useFilters } from "@/lib/client/use-filters";
import { fmtPct, fmtPp, monthLabel } from "@/lib/format";
import { toCsvText } from "@/lib/csv";
import type { GeoRow, ReviewSummary } from "@/lib/services/program";
import type { GeneratedReport, IndicatorAssessment, MonthlyComparison, ProgramInsight, ProgramMetrics, RecommendedAction, RiskAssessment } from "@/lib/types";

interface ReviewResponse {
  filters: { month: string; district?: string };
  scopeLabel: string;
  previousMonth: string | null;
  metrics: ProgramMetrics;
  comparison: MonthlyComparison;
  risk: RiskAssessment;
  insights: ProgramInsight[];
  options: { months: string[]; districts: string[]; blocks: string[] };
  sections: ReviewSummary["sections"];
}

const actionColumns: Column<RecommendedAction>[] = [
  { key: "id", header: "ID", cell: (a) => <span className="font-mono text-xs">{a.id}</span>, value: (a) => a.id },
  { key: "title", header: "Action", cell: (a) => <div><div className="font-medium">{a.title}</div><div className="text-xs text-muted-foreground">{a.reason}</div></div>, value: (a) => a.title },
  { key: "target", header: "Target", cell: (a) => <span className="whitespace-nowrap">{a.target}</span>, value: (a) => a.target },
  { key: "metric", header: "Supporting metric", cell: (a) => <span className="text-xs">{a.supportingMetric}</span>, value: (a) => a.supportingMetric },
  { key: "priority", header: "Priority", cell: (a) => <PriorityBadge priority={a.priority} />, value: (a) => a.priority },
  { key: "owner", header: "Owner*", cell: (a) => <span className="whitespace-nowrap">{a.proposedOwner}</span>, value: (a) => a.proposedOwner },
  { key: "due", header: "Due*", cell: (a) => <span className="whitespace-nowrap tabular">{a.proposedDueDate}</span>, value: (a) => a.proposedDueDate },
  { key: "status", header: "Status*", cell: (a) => <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{a.proposedStatus}</span>, value: (a) => a.proposedStatus },
];

function List({ items, testId }: { items: string[]; testId?: string }) {
  if (!items.length) return <p className="text-sm text-muted-foreground" data-testid={testId}>Nothing to report for this scope.</p>;
  return (
    <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed marker:text-muted-foreground/70" data-testid={testId}>
      {items.map((t, i) => (
        <li key={i}>{t}</li>
      ))}
    </ul>
  );
}

function GeoMini({ rows, empty, limit, noun, testId }: { rows: GeoRow[]; empty: string; limit: number; noun: string; testId?: string }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const shown = all ? rows : rows.slice(0, limit);
  return (
    <div data-testid={testId}>
      <p className="mb-2 text-xs text-muted-foreground" data-testid={testId ? `${testId}-count` : undefined}>
        {rows.length > limit && !all ? `Showing the ${limit} highest-priority of ${rows.length} ${noun}` : `All ${rows.length} ${noun}`}, ranked by priority, gap score and size.
      </p>
    <ul className="divide-y text-sm">
      {shown.map((r) => (
        <li key={r.key} className="py-2 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{r.level === "block" ? `${r.district} › ${r.shortName}` : r.name}</span>
            <StatusBadge status={r.status} />
            <PriorityBadge priority={r.priority} />
            <span className="text-xs text-muted-foreground">{r.schools} schools{r.smallSample ? " · small sample" : ""}</span>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{r.explanation}</p>
        </li>
      ))}
    </ul>
      {rows.length > limit ? (
        <Button size="sm" variant="ghost" className="mt-2" onClick={() => setAll((v) => !v)} data-testid={testId ? `${testId}-toggle` : undefined}>
          {all ? "Show fewer" : `Show all ${rows.length}`}
        </Button>
      ) : null}
    </div>
  );
}

function summaryMarkdown(d: ReviewResponse): string {
  const s = d.sections;
  const out = [`# Monthly program review — ${d.scopeLabel}`, "", "_Synthetic assessment data. Prepared from deterministic program metrics._", "", "## 1. Executive overview", s.overview, "", "## 2. Key achievements", ...s.achievements.map((x) => `- ${x}`), "", "## 3. Month-over-month changes", ...s.changes.map((x) => `- ${x}`), "", "## 4. Major gaps", ...s.gaps.map((x) => `- ${x}`), "", `## 5. Critical / at-risk districts (${s.criticalDistricts.length}, ranked by priority)`, ...(s.criticalDistricts.length ? s.criticalDistricts.map((r) => `- ${r.name} — ${r.status} (${r.priority}): ${r.explanation}`) : ["- None"]), "", `## 6. Critical blocks (${s.criticalBlocks.length}, ranked by priority)`, ...(s.criticalBlocks.length ? s.criticalBlocks.map((r) => `- ${r.district} › ${r.shortName} — ${r.status}: ${r.explanation}`) : ["- None"]), "", "## 7. Priority indicators", ...s.priorityIndicators.map((i) => `- ${i.label}: ${fmtPct(i.value)} (${i.status}, ${fmtPp(i.gapToTarget)} below target)`), "", "## 8. Discussion points for leadership", ...s.discussion.map((x) => `- ${x}`), "", "## 9. Suggested next actions (proposed — owners, due dates and statuses are application-generated, not commitments)", "| ID | Action | Target | Metric | Priority | Owner* | Due* | Status* |", "|---|---|---|---|---|---|---|---|", ...s.actions.map((a) => `| ${a.id} | ${a.title} | ${a.target} | ${a.supportingMetric} | ${a.priority} | ${a.proposedOwner} | ${a.proposedDueDate} | ${a.proposedStatus} |`)];
  return out.join("\n");
}

const REVIEW_KEYS = ["month", "district"] as const;

export function ReviewViewClient() {
  const { filters, query } = useFilters(REVIEW_KEYS);
  const { data, error, loading, reload } = useApi<ReviewResponse>(`/api/review?${query}`);
  const d = data;
  useCanonicalFilters(loading || error || !d ? undefined : d.filters, REVIEW_KEYS);
  const [report, setReport] = useState<GeneratedReport | null>(null);
  const [generating, setGenerating] = useState(false);
  const [useAI, setUseAI] = useState(true);
  const [reportKey, setReportKey] = useState("");

  // Never show the previous scope's data under a new filter selection.
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!d) return <PageSkeleton />;
  const s = d.sections;
  const key = `${d.filters.month}|${d.filters.district ?? ""}`;
  const currentReport = reportKey === key ? report : null;

  const generate = async () => {
    setGenerating(true);
    try {
      const r = await postJson<GeneratedReport>("/api/review/narrative", { month: d.filters.month, district: d.filters.district, useAI });
      setReport(r);
      setReportKey(key);
      toast.success(r.meta.mode === "llm" ? "AI narrative generated and validated" : "Deterministic narrative generated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Generation failed");
    } finally {
      setGenerating(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summaryMarkdown(d));
      toast.success("Review summary copied");
    } catch {
      toast.error("Clipboard unavailable");
    }
  };

  return (
    <div>
      <PageHeader
        title="Review Center"
        description="Monthly program review preparation. The structured summary below is built entirely from deterministic metrics and the risk engine — no AI is required."
        actions={
          <>
            {loading ? <InlineLoading /> : null}
            <Button size="sm" variant="outline" onClick={copy}><Copy className="size-3.5" /> Copy summary</Button>
            <Button size="sm" variant="outline" onClick={() => downloadText(`review_${d.filters.month}${d.filters.district ? `_${d.filters.district.replace(/\s/g, "")}` : ""}.json`, JSON.stringify(d, null, 2), "application/json")}><FileJson className="size-3.5" /> Export JSON</Button>
            <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="size-3.5" /> Print</Button>
          </>
        }
      />
      <FilterBar months={d.options.months} districts={d.options.districts} blocks={[]} activeMonth={d.filters.month} show={["month", "district"]} />
      <div className="space-y-4" data-testid="review-summary">
        <Section title="1 · Executive overview" description={d.scopeLabel}>
          <p className="max-w-4xl border-l-[3px] border-primary/70 pl-3 text-[15px] leading-relaxed text-foreground" data-testid="review-overview">{s.overview}</p>
        </Section>
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="2 · Key achievements"><List items={s.achievements} /></Section>
          <Section title="3 · Month-over-month changes" description={d.previousMonth ? `vs ${monthLabel(d.previousMonth)} · pp = percentage points` : undefined}><List items={s.changes} /></Section>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="4 · Major gaps"><List items={s.gaps} /></Section>
          <Section title="7 · Priority indicators" description="Ordered by gap to the 75% target">
            {s.priorityIndicators.length ? (
              <ul className="space-y-2">
                {s.priorityIndicators.map((i: IndicatorAssessment) => (
                  <li key={i.indicator} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-medium">{i.label}</span>
                    <span className="flex items-center gap-2 tabular">{fmtPct(i.value)} <span className="text-xs text-muted-foreground">−{fmtPp(i.gapToTarget)}</span><StatusBadge status={i.status} /></span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">All indicators meet the target.</p>
            )}
          </Section>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="5 · Critical and at-risk districts"><GeoMini rows={s.criticalDistricts} limit={6} noun="districts" testId="review-districts" empty="No district is At Risk or Critical in this scope." /></Section>
          <Section title="6 · Critical blocks"><GeoMini rows={s.criticalBlocks} limit={8} noun="Critical blocks" testId="review-blocks" empty="No block is Critical in this scope." /></Section>
        </div>
        <Section title="8 · Discussion points for leadership"><List items={s.discussion} testId="discussion-points" /></Section>
        <Section
          title="9 · Suggested next actions"
          description="* Owner, due date and status are proposed, application-generated values — not real commitments. Due dates are derived from the reporting month end + priority SLA."
          actions={<Button size="sm" variant="outline" onClick={() => downloadText(`actions_${d.filters.month}.csv`, toCsvText(["id", "title", "target", "supporting_metric", "priority", "proposed_owner", "proposed_due_date", "proposed_status"], s.actions.map((a) => [a.id, a.title, a.target, a.supportingMetric, a.priority, a.proposedOwner, a.proposedDueDate, a.proposedStatus])), "text/csv")}>Export actions CSV</Button>}
        >
          <DataTable testId="actions-table" rows={s.actions} columns={actionColumns} rowKey={(a) => a.id} pageSize={10} />
        </Section>
        <Section title="Supporting insights"><InsightList insights={d.insights} /></Section>

        <Section
          title="Report-ready narrative"
          description="Turns the structured facts above into a narrative section with citations. Uses the configured AI provider when available; otherwise a clearly labelled deterministic template."
          actions={
            <>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <input type="checkbox" className="size-3.5 accent-[var(--primary)]" checked={useAI} onChange={(e) => setUseAI(e.target.checked)} /> Use AI if configured
              </label>
              <Button size="sm" onClick={generate} disabled={generating || loading} data-testid="generate-review">
                <Wand2 className="size-3.5" /> {generating ? "Generating…" : currentReport ? "Regenerate" : "Generate narrative"}
              </Button>
            </>
          }
        >
          {currentReport ? <ReportView report={currentReport} fileStem={`review_${d.filters.month}`} /> : <Notice>No narrative generated yet for {d.scopeLabel}. The structured summary above is already review-ready.</Notice>}
        </Section>
        {filters.district ? null : <p className="text-[11px] text-muted-foreground">Tip: select a district to prepare a district-level review.</p>}
      </div>
    </div>
  );
}
