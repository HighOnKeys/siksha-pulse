"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, FileUp, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PageHeader, Section, Notice } from "@/components/kit/section";
import { ErrorState, PageSkeleton } from "@/components/kit/states";
import { StatusBadge } from "@/components/kit/status";
import { useApi } from "@/lib/client/use-api";
import { INDICATORS, RISK_BANDS, RISK_THRESHOLDS, SMALL_SAMPLE_SCHOOLS, STATUS_PRIORITY } from "@/lib/config/risk";
import { fmtInt, fmtPct, monthLabel } from "@/lib/format";
import type { DataValidationReport, ReconciliationRow, RiskStatus } from "@/lib/types";

interface QualityResponse {
  report: DataValidationReport;
  grants: {
    counts: { grants: number; financeRows: number; performanceRows: number; evidenceAssets: number };
    errors: string[];
    finance: { grantId: string; month: string; approvedBudget: number; cumulativeUtilized: number; rate: number | null; warnings: string[] }[];
    performance: { grantId: string; month: string; mismatches: ReconciliationRow[] }[];
  };
}

function Checks({ checks }: { checks: DataValidationReport["checks"] }) {
  return (
    <ul className="divide-y text-sm" data-testid="quality-checks">
      {checks.map((c) => (
        <li key={c.id} className="flex gap-2 py-2 first:pt-0 last:pb-0">
          {c.passed ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#0b6b1c]" aria-label="Passed" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-label="Flagged" />}
          <div>
            <div className="font-medium">{c.label}</div>
            <div className="text-xs text-muted-foreground">{c.detail}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function ReportSummary({ r }: { r: DataValidationReport }) {
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
        <div><dt className="text-xs text-muted-foreground">Records imported</dt><dd className="font-semibold tabular">{fmtInt(r.recordsImported)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Records rejected</dt><dd className="font-semibold tabular">{fmtInt(r.recordsRejected)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Duplicate records</dt><dd className="font-semibold tabular">{fmtInt(r.duplicateRecords)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Schools · districts · blocks</dt><dd className="font-semibold tabular">{fmtInt(r.distinctSchools)} · {r.districts} · {r.blocks}</dd></div>
      </dl>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th className="py-1.5 text-left font-medium">File</th>
              <th className="py-1.5 text-right font-medium">Read</th>
              <th className="py-1.5 text-right font-medium">Imported</th>
              <th className="py-1.5 text-right font-medium">Rejected</th>
            </tr>
          </thead>
          <tbody>
            {r.files.map((f) => (
              <tr key={f.file} className="border-b align-top last:border-0">
                <td className="py-1.5 font-mono text-xs">
                  {f.file}
                  {f.errors.length ? (
                    <ul className="mt-1 list-disc pl-4 font-sans text-[11px] text-red-800">
                      {f.errors.slice(0, 8).map((e, i) => <li key={i}>Row {e.row}: {e.message}</li>)}
                      {f.errors.length > 8 ? <li>…and {f.errors.length - 8} more</li> : null}
                    </ul>
                  ) : null}
                </td>
                <td className="py-1.5 text-right tabular">{fmtInt(f.rowsRead)}</td>
                <td className="py-1.5 text-right tabular">{fmtInt(f.rowsImported)}</td>
                <td className="py-1.5 text-right tabular">{fmtInt(f.rowsRejected)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {r.missingFields.length ? (
        <p className="text-xs text-amber-800">Missing values: {r.missingFields.map((m) => `${m.field} (${m.count})`).join(", ")}. Rows with missing required values are rejected, never zero-filled.</p>
      ) : (
        <p className="text-xs text-muted-foreground">No missing required values.</p>
      )}
    </div>
  );
}

function Validator() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DataValidationReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/ingest/validate", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? `Validation failed (${res.status})`);
      setResult(j.report);
      toast.success("Validation complete");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Validation failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Dry-run a new monthly PBL CSV against the same schema and consistency checks used at import. Nothing is stored. To add a month permanently, place the file in <code className="rounded bg-muted px-1 text-xs">data/raw/pbl/</code> and run <code className="rounded bg-muted px-1 text-xs">npm run seed</code>.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border bg-card px-3 py-1.5 text-sm hover:bg-muted">
          <FileUp className="size-4" />
          <span>{file ? file.name : "Choose CSV…"}</span>
          <input type="file" accept=".csv,text/csv" className="sr-only" data-testid="validator-file" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setResult(null); setError(null); }} />
        </label>
        <Button size="sm" onClick={run} disabled={!file || busy} data-testid="validator-run">{busy ? "Validating…" : "Validate"}</Button>
        <span className="text-xs text-muted-foreground">.csv only · max 5 MB</span>
      </div>
      {error ? <p role="alert" className="flex items-center gap-1.5 text-sm text-red-800"><XCircle className="size-4" /> {error}</p> : null}
      {result ? (
        <div className="space-y-3 rounded-md border p-3" data-testid="validator-result">
          <ReportSummary r={result} />
          <Checks checks={result.checks} />
        </div>
      ) : null}
    </div>
  );
}

export function DataViewClient() {
  const { data, error, reload } = useApi<QualityResponse>("/api/data-quality");
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  const r = data.report;
  const g = data.grants;
  const financeFlags = g.finance.filter((f) => f.warnings.length);
  const perfFlags = g.performance.filter((p) => p.mismatches.length);

  return (
    <div>
      <PageHeader title="Data & Methodology" description="How every number in SikshaPulse is produced: import validation, metric definitions, risk thresholds, assumptions and the data-quality issues found in the supplied files." />
      <div className="space-y-4">
        <Notice tone="synthetic">
          All data in this application is synthetic, supplied as part of a hiring assessment. District, block and school names are coded labels (e.g. “District AA”); grant donors, budget units, draft texts and evidence media are synthetic. Nothing represents real geography, schools, students, donors or programs.
        </Notice>

        <Section title="Import validation" description={`PBL monthly files · months ${r.months.map((m) => monthLabel(m, true)).join(", ")}`}>
          <ReportSummary r={r} />
        </Section>

        <Section title="Consistency checks" description="Run on every import. A flagged check is surfaced, not silently corrected.">
          <Checks checks={r.checks} />
        </Section>

        <Section title="Metric definitions" description="Rates are ratios of sums (weighted), never averages of percentages. A rate with a zero denominator is shown as “—”, not 0%.">
          <div className="grid gap-3 md:grid-cols-3">
            {Object.entries(INDICATORS).map(([k, d]) => (
              <div key={k} className="rounded-md border p-3 text-sm">
                <div className="font-medium">{d.label}</div>
                <p className="mt-1 text-xs text-muted-foreground">{d.definition}</p>
                <p className="mt-2 font-mono text-[11px]">numerator: {d.numerator}</p>
                <p className="font-mono text-[11px]">denominator: {d.denominator}</p>
              </div>
            ))}
          </div>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            <li>Month-over-month change for rates is shown in percentage points (pp) and, separately, as a relative % change. Counts show absolute and relative change.</li>
            <li>Grade and subject filters rescope enrollment and attendance only. Participation and evidence are recorded per school, not per grade or subject, so they stay school-level.</li>
            <li>Attendance is used as reported. 2,560 PBL-conducting rows record attendance for grades or subjects they did not declare; declarations are reported as coverage only (see the flagged check above).</li>
          </ul>
        </Section>

        <Section title="Risk engine" description="Deterministic; thresholds live in one config file (src/lib/config/risk.ts)">
          <div className="grid gap-4 md:grid-cols-2">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground"><tr className="border-b"><th className="py-1.5 text-left font-medium">Status</th><th className="py-1.5 text-left font-medium">Indicator value</th><th className="py-1.5 text-left font-medium">Priority</th></tr></thead>
              <tbody>
                {(Object.keys(RISK_BANDS) as RiskStatus[]).map((s) => (
                  <tr key={s} className="border-b last:border-0"><td className="py-1.5"><StatusBadge status={s} /></td><td className="py-1.5 tabular">{RISK_BANDS[s]}</td><td className="py-1.5">{STATUS_PRIORITY[s]}</td></tr>
                ))}
              </tbody>
            </table>
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
              <li>Lower bounds are inclusive: exactly {fmtPct(RISK_THRESHOLDS.onTrack, 0)} is On Track, exactly {fmtPct(RISK_THRESHOLDS.behind, 0)} is Behind, exactly {fmtPct(RISK_THRESHOLDS.atRisk, 0)} is At Risk.</li>
              <li>Overall status of a school, block or district = its worst indicator.</li>
              <li>Ranking: priority level, then gap score (sum of percentage points below the 75% target across indicators), then school count.</li>
              <li>Geographies with fewer than {SMALL_SAMPLE_SCHOOLS} schools are flagged “small sample”.</li>
              <li>No indicator data (zero denominator) → “No Data”, never a status.</li>
            </ul>
          </div>
        </Section>

        <Section title="Grant data reconciliation" description={`${g.counts.grants} grants · ${g.counts.financeRows} finance rows · ${g.counts.performanceRows} performance rows · ${g.counts.evidenceAssets} evidence assets`}>
          <div className="space-y-4 text-sm">
            {g.errors.length ? (
              <ul className="list-disc pl-5 text-xs text-red-800">{g.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
            ) : (
              <p className="text-xs text-muted-foreground">All grant files passed schema validation.</p>
            )}
            <div>
              <h3 className="mb-1 text-xs font-medium text-muted-foreground">Finance consistency ({financeFlags.length} of {g.finance.length} grant-months flagged)</h3>
              {financeFlags.length ? (
                <ul className="space-y-2" data-testid="finance-flags">
                  {financeFlags.map((f) => (
                    <li key={`${f.grantId}-${f.month}`} className="rounded-md border p-2">
                      <div className="text-xs font-medium">{f.grantId} · {monthLabel(f.month)} · cumulative {fmtInt(f.cumulativeUtilized)} of {fmtInt(f.approvedBudget)} units ({fmtPct(f.rate)})</div>
                      <ul className="mt-1 list-disc pl-5 text-[11px] text-amber-900">{f.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-xs text-muted-foreground">No finance inconsistencies.</p>}
            </div>
            <div>
              <h3 className="mb-1 text-xs font-medium text-muted-foreground">Supplied grant performance vs recomputation from school records ({perfFlags.length} of {g.performance.length} grant-months differ)</h3>
              {perfFlags.length ? (
                <ul className="space-y-2">
                  {perfFlags.map((p) => (
                    <li key={`${p.grantId}-${p.month}`} className="rounded-md border p-2 text-xs">
                      <div className="font-medium">{p.grantId} · {monthLabel(p.month)}</div>
                      {p.mismatches.map((m) => (
                        <div key={m.metric} className="mt-1"><span className="font-medium">{m.metric}</span>: supplied {m.supplied}, recomputed {m.recomputed}{m.note ? <span className="text-muted-foreground"> — {m.note}</span> : null}</div>
                      ))}
                    </li>
                  ))}
                </ul>
              ) : <p className="text-xs text-muted-foreground">All supplied performance figures reproduce exactly.</p>}
            </div>
          </div>
        </Section>

        <Section title="Validate a new monthly file"><Validator /></Section>
      </div>
    </div>
  );
}
