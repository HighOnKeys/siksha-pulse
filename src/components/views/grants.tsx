"use client";

import { useState } from "react";
import Image from "next/image";
import { AlertTriangle, CheckCircle2, ImageOff, Wand2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PageHeader, Section, Notice } from "@/components/kit/section";
import { ErrorState, EmptyState, InlineLoading, PageSkeleton } from "@/components/kit/states";
import { NativeSelect } from "@/components/kit/native-select";
import { KpiCard } from "@/components/kit/kpi";
import { StatusBadge } from "@/components/kit/status";
import { FinanceChart } from "@/components/charts/charts";
import { ReportView, SYNTHETIC_MEDIA_LABEL } from "@/components/report/report-view";
import { postJson, useApi } from "@/lib/client/use-api";
import { useFilters } from "@/lib/client/use-filters";
import { fmtInt, fmtPct, monthLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { GrantBundle } from "@/lib/grants/compute";
import type { EvidenceAsset, GeneratedReport, GrantProfile } from "@/lib/types";

interface GrantsResponse {
  grants: (GrantProfile & { months: string[] })[];
  month?: string;
  bundle?: GrantBundle;
}

function EvidenceCard({ e, muted }: { e: EvidenceAsset; muted?: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <figure className={cn("overflow-hidden rounded-xl border bg-card shadow-[0_1px_2px_rgba(15,27,45,0.04)]", muted && "opacity-80")} data-testid="evidence-card">
      <div className="relative aspect-[3/2] bg-muted">
        {failed ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground">
            <ImageOff className="size-5" /> Asset could not be loaded: {e.relativePath}
          </div>
        ) : (
          <Image src={e.publicUrl} alt={`${e.title} — ${e.description}`} fill sizes="(min-width: 1024px) 33vw, 100vw" className="object-cover" onError={() => setFailed(true)} />
        )}
        <span className="absolute top-2 left-2 rounded bg-amber-100/95 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-amber-900 uppercase ring-1 ring-amber-300">Synthetic</span>
      </div>
      <figcaption className="space-y-1.5 p-3 text-xs">
        <div className="flex items-start justify-between gap-2">
          <span className="text-sm font-medium text-foreground">{e.title}</span>
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] whitespace-nowrap">{e.recordId}</span>
        </div>
        <p className="text-muted-foreground">{e.description}</p>
        <dl className="grid grid-cols-3 gap-1 text-[11px]">
          <div><dt className="text-muted-foreground">Type</dt><dd>{e.recordType}</dd></div>
          <div><dt className="text-muted-foreground">District</dt><dd>{e.district === "District Group" ? "Grant-level (multiple)" : e.district}</dd></div>
          <div><dt className="text-muted-foreground">Month</dt><dd>{monthLabel(e.month, true)}</dd></div>
        </dl>
        <p className="font-mono text-[10.5px] text-muted-foreground">{e.relativePath}</p>
        <p className="text-muted-foreground"><span className="font-medium text-foreground">Usage note:</span> {e.usageNote}</p>
        <p className="rounded bg-amber-50 px-2 py-1 font-medium text-amber-900 ring-1 ring-amber-200" data-testid="synthetic-label">{SYNTHETIC_MEDIA_LABEL}</p>
      </figcaption>
    </figure>
  );
}

export function GrantsViewClient() {
  const { filters, setFilters } = useFilters(["grant", "month"]);
  const list = useApi<GrantsResponse>("/api/grants");
  const grantId = filters.grant ?? list.data?.grants[0]?.grantId;
  const url = grantId ? `/api/grants?grant=${encodeURIComponent(grantId)}${filters.month ? `&month=${filters.month}` : ""}` : null;
  const { data, error, loading, reload } = useApi<GrantsResponse>(url);
  const d = data;
  const [report, setReport] = useState<GeneratedReport | null>(null);
  const [reportKey, setReportKey] = useState("");
  const [generating, setGenerating] = useState(false);
  const [useAI, setUseAI] = useState(true);

  if (list.error) return <ErrorState message={list.error} onRetry={list.reload} />;
  // Never show the previous scope's data under a new filter selection.
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!d?.bundle || !d.month) return <PageSkeleton />;
  const b = d.bundle;
  const month = d.month;
  const p = b.profile;
  const fin = b.finance;
  const perf = b.performance;
  const m = b.recomputed.metrics;
  const key = `${p.grantId}|${month}`;
  const current = reportKey === key ? report : null;

  const generate = async () => {
    setGenerating(true);
    try {
      const r = await postJson<GeneratedReport>("/api/grants/report", { grantId: p.grantId, month, useAI });
      setReport(r);
      setReportKey(key);
      toast.success(r.meta.mode === "llm" ? "AI report section generated and validated" : "Deterministic report section generated");
      setTimeout(() => document.getElementById("report")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Generation failed");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Grant Reporting Assistant"
        description="Assemble a report-ready grant section from finance rows, recomputed program outcomes, recorded milestones and indexed evidence. Every claim links to a verified fact."
        actions={
          <>
            {loading ? <InlineLoading /> : null}
            <NativeSelect label="Grant" testId="grant-select" className="w-full sm:w-72" value={p.grantId} onChange={(v) => setFilters({ grant: v })} options={d.grants.map((g) => ({ value: g.grantId, label: g.grantName }))} />
            <NativeSelect label="Reporting month" testId="grant-month" className="w-full sm:w-44" value={month} onChange={(v) => setFilters({ month: v })} options={b.months.map((x) => ({ value: x, label: monthLabel(x) }))} />
            <Button className="self-end" onClick={generate} disabled={generating || loading} data-testid="generate-grant-report">
              <Wand2 className="size-4" /> {generating ? "Generating…" : "Generate report section"}
            </Button>
          </>
        }
      />
      <div className="space-y-4">
        <Notice tone="synthetic">Grant labels, donors, budget units, write-ups and media are synthetic assessment data. Budget figures are in the package’s abstract “units”, not currency.</Notice>

        {/* A. Profile */}
        <Section title="A · Grant profile">
          <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-5">
            <div><dt className="text-xs text-muted-foreground">Grant</dt><dd className="font-medium" data-testid="grant-name">{p.grantName}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Donor (synthetic label)</dt><dd className="font-medium">{p.donor}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Grant ID</dt><dd className="font-mono text-xs">{p.grantId}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Period</dt><dd className="tabular">{p.periodStart} → {p.periodEnd}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Covered districts</dt><dd>{p.coveredDistricts.join(", ")}</dd></div>
            {perf ? (
              <>
                <div><dt className="text-xs text-muted-foreground">Report due</dt><dd className="tabular">{perf.reportDueDate}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Recorded report status</dt><dd>{perf.reportStatus}</dd></div>
              </>
            ) : null}
          </dl>
        </Section>

        {/* B. Finance */}
        <Section title="B · Financial summary" description={`${monthLabel(month)} · approved budget taken once per grant; monthly and cumulative utilization kept separate`}>
          {fin ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <KpiCard testId="fin-approved" label="Approved budget" value={`${fmtInt(fin.approvedBudget)}`} sub={`units · Σ of ${fin.lines.length} budget lines`} definition="Sum of approved_budget_units across distinct budget lines. The per-line value repeats every month and is not summed across months." />
                <KpiCard testId="fin-monthly" label="Utilized this month" value={fmtInt(fin.monthlyUtilized)} sub="units · Σ monthly_utilized_units" />
                <KpiCard testId="fin-cumulative" label="Cumulative utilized" value={fmtInt(fin.cumulativeUtilized)} sub="units · Σ cumulative_utilized_units" />
                <KpiCard testId="fin-rate" label="Cumulative utilization" value={fmtPct(fin.cumulativeUtilizationRate)} sub={`${fmtInt(fin.cumulativeUtilized)} ÷ ${fmtInt(fin.approvedBudget)}`} />
              </div>
              <div className="grid gap-6 2xl:grid-cols-5">
                <div className="2xl:col-span-2">
                  <FinanceChart approved={fin.approvedBudget} data={b.financeTrend.map((t) => ({ label: monthLabel(t.month, true), monthlyUtilized: t.monthlyUtilized, cumulativeUtilized: t.cumulativeUtilized }))} />
                </div>
                <div className="overflow-x-auto 2xl:col-span-3">
                  <table className="w-full min-w-[620px] text-sm" data-testid="budget-lines">
                    <thead className="text-xs text-muted-foreground">
                      <tr className="border-b">
                        <th className="py-2 text-left font-medium">Budget line</th>
                        <th className="py-2 text-right font-medium">Approved</th>
                        <th className="py-2 text-right font-medium">Month</th>
                        <th className="py-2 text-right font-medium">Cumulative</th>
                        <th className="py-2 text-right font-medium">Rate</th>
                        <th className="py-2 text-right font-medium">Supplied rate</th>
                        <th className="py-2 text-center font-medium">Chain</th>
                        <th className="py-2 pl-2 text-left font-medium">Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fin.lines.map((l) => (
                        <tr key={l.budgetLine} className="border-b last:border-0">
                          <td className="py-2">{l.budgetLine}<div className="text-[10.5px] text-muted-foreground">row {l.source.row}</div></td>
                          <td className="py-2 text-right tabular">{l.approved}</td>
                          <td className="py-2 text-right tabular">{l.monthlyUtilized}</td>
                          <td className="py-2 text-right tabular">{l.cumulativeUtilized}</td>
                          <td className="py-2 text-right font-medium tabular">{fmtPct(l.computedRate)}</td>
                          <td className={cn("py-2 text-right tabular", l.computedRate !== null && Math.abs(l.computedRate - l.suppliedRate) > 0.00051 ? "text-amber-700" : "text-muted-foreground")}>{fmtPct(l.suppliedRate, 2)}</td>
                          <td className="py-2 text-center">
                            {l.chainConsistent ? <CheckCircle2 className="mx-auto size-4 text-[#0b6b1c]" aria-label="Consistent" /> : <span title={`Expected ${l.expectedCumulative}`}><XCircle className="mx-auto size-4 text-amber-600" aria-label={`Expected ${l.expectedCumulative}`} /></span>}
                          </td>
                          <td className="py-2 pl-2 text-xs text-muted-foreground">{l.financeNote}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              {fin.warnings.length ? (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <p className="mb-1 flex items-center gap-1.5 font-medium"><AlertTriangle className="size-3.5" /> Finance consistency flags ({fin.warnings.length})</p>
                  <ul className="list-disc space-y-0.5 pl-5">{fin.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
                </div>
              ) : null}
            </div>
          ) : (
            <EmptyState title="No finance rows for this month" />
          )}
        </Section>

        {/* C. Performance */}
        <Section title="C · Program performance" description={`Recomputed from raw PBL school records in ${p.coveredDistricts.join(", ")} · ${monthLabel(month)}`}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <KpiCard label="Sampled school records" value={fmtInt(m.totalSchools)} />
              <KpiCard label="Completed PBL" value={fmtInt(m.participatingSchools)} />
              <KpiCard label="PBL completion rate" value={fmtPct(m.participation.value)} meter={m.participation.value} status={b.recomputed.risk.indicators[0].status} />
              <KpiCard label="Evidence submission" value={fmtPct(m.evidence.value)} meter={m.evidence.value} sub={`${fmtInt(m.evidenceSchools)} of ${fmtInt(m.participatingSchools)} conducting`} status={b.recomputed.risk.indicators[1].status} />
              <KpiCard label="Attendance rate" value={fmtPct(m.attendance.value)} meter={m.attendance.value} sub={`${fmtInt(m.totalAttendance)} ÷ (2 × ${fmtInt(m.totalEnrollment)})`} status={b.recomputed.risk.indicators[2].status} />
              <div className="flex flex-col gap-1.5 rounded-xl border bg-card p-3.5 shadow-[0_1px_2px_rgba(15,27,45,0.04)]">
                <span className="text-xs font-medium text-muted-foreground">Risk status</span>
                <StatusBadge status={b.recomputed.risk.overallStatus} />
                <span className="text-xs text-muted-foreground">Engine (worst indicator). Grant file: {perf?.riskStatus ?? "—"}</span>
              </div>
            </div>
            {b.recomputed.outliers.length ? (
              <Notice tone="warning">
                <span data-testid="grant-outlier-notice">
                  <strong>Data-quality flag:</strong> {b.recomputed.outliers.map((o) => `${o.schoolCode} (${o.district}) Class ${o.grade} enrollment ${fmtInt(o.enrollment)} vs program median ${fmtInt(o.median)}`).join("; ")}. The attendance rate above includes it as reported; excluding the flagged school it is <strong>{fmtPct(b.recomputed.attendanceExcludingOutliers?.value ?? null)}</strong>
                  {b.recomputed.statusExcludingOutliers ? ` (overall ${b.recomputed.statusExcludingOutliers})` : ""}. Verify the enrollment figure before reporting it to the donor.
                </span>
              </Notice>
            ) : null}
            {b.reconciliation.length ? (
              <div className="overflow-x-auto">
                <h3 className="mb-1 text-xs font-medium text-muted-foreground">Reconciliation — supplied grant performance file vs recomputation from raw school data</h3>
                <table className="w-full min-w-[620px] text-sm" data-testid="reconciliation">
                  <thead className="text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="py-2 text-left font-medium">Metric</th>
                      <th className="py-2 text-right font-medium">Supplied</th>
                      <th className="py-2 text-right font-medium">Recomputed</th>
                      <th className="py-2 pl-3 text-left font-medium">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {b.reconciliation.map((r) => (
                      <tr key={r.metric} className="border-b align-top last:border-0">
                        <td className="py-2">{r.metric}</td>
                        <td className="py-2 text-right tabular">{r.supplied}</td>
                        <td className="py-2 text-right tabular">{r.recomputed}</td>
                        <td className="py-2 pl-3 text-xs">
                          {r.matches ? <span className="inline-flex items-center gap-1 text-[#0b6b1c]"><CheckCircle2 className="size-3.5" /> Matches</span> : <span className="inline-flex items-center gap-1 text-amber-700"><AlertTriangle className="size-3.5" /> Differs</span>}
                          {r.note ? <p className="mt-0.5 max-w-md text-muted-foreground">{r.note}</p> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </Section>

        {/* D. Milestones */}
        <Section title="D · Milestones" description="Exactly as recorded in milestone_summary — nothing added">
          {perf?.milestones.length ? (
            <table className="w-full text-sm" data-testid="milestones">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b"><th className="py-2 text-left font-medium">Milestone</th><th className="py-2 text-left font-medium">Status</th><th className="py-2 text-left font-medium">Owner</th></tr>
              </thead>
              <tbody>
                {perf.milestones.map((ms) => (
                  <tr key={ms.name} className="border-b last:border-0">
                    <td className="py-2">{ms.name}</td>
                    <td className="py-2"><span className={cn("rounded px-1.5 py-0.5 text-xs font-medium", ms.status === "Completed" ? "bg-[#e7f6ea] text-[#0b6b1c]" : ms.status === "At Risk" ? "bg-[#fdeee6] text-[#9a3b12]" : "bg-muted")}>{ms.status}</span></td>
                    <td className="py-2 text-muted-foreground">{ms.owner}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <EmptyState title="No milestone information recorded" detail="The grant performance file has no milestone entries for this month. None are inferred." />
          )}
        </Section>

        {/* E. Evidence */}
        <Section title="E · Evidence gallery" description="Linked by grant_id and reporting_month from the evidence index, loaded from the exact relative_path">
          <div className="space-y-4">
            {b.evidence.thisMonth.length ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{b.evidence.thisMonth.map((e) => <EvidenceCard key={e.recordId} e={e} />)}</div>
            ) : (
              <EmptyState title={`No evidence indexed for ${monthLabel(month)}`} detail="The report will state that no evidence assets are available for this month rather than invent any." />
            )}
            {b.evidence.earlier.length ? (
              <div>
                <h3 className="mb-2 text-xs font-medium text-muted-foreground">Earlier in the grant period (not cited in this month’s report)</h3>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{b.evidence.earlier.map((e) => <EvidenceCard key={e.recordId} e={e} muted />)}</div>
              </div>
            ) : null}
          </div>
        </Section>

        {/* F. Report */}
        <Section
          id="report"
          title="F · Report section"
          description="Verified facts → narrative → guardrail validation → report. Facts, narrative and evidence are shown separately."
          actions={
            <>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <input type="checkbox" className="size-3.5 accent-[var(--primary)]" checked={useAI} onChange={(e) => setUseAI(e.target.checked)} /> Use AI if configured
              </label>
              <Button size="sm" onClick={generate} disabled={generating || loading}>
                <Wand2 className="size-3.5" /> {generating ? "Generating…" : current ? "Regenerate" : "Generate"}
              </Button>
            </>
          }
        >
          {current ? (
            <ReportView report={current} fileStem={`${p.grantId}_${month}_report`} />
          ) : (
            <EmptyState title="No report generated yet" detail="Generate a report section. It works with AI disabled: the deterministic generator writes the section directly from the verified facts." action={<Button size="sm" onClick={generate} disabled={generating}><Wand2 className="size-3.5" /> Generate report section</Button>} />
          )}
          {perf?.draftReportText ? (
            <details className="mt-4 rounded-md border p-3 text-xs">
              <summary className="cursor-pointer font-medium">Supplied draft text (source material, not used verbatim)</summary>
              <p className="mt-2 text-muted-foreground">{perf.draftReportText}</p>
              <p className="mt-2 text-amber-800">Note: the supplied draft’s evidence rate divides by all sampled schools; SikshaPulse divides by PBL-conducting schools. See the reconciliation table.</p>
            </details>
          ) : null}
        </Section>
      </div>
    </div>
  );
}
