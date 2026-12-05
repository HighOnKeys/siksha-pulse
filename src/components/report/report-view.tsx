"use client";

import { useState } from "react";
import { Check, Copy, FileJson, FileText, Printer, ShieldCheck, ShieldAlert, Sparkles, Cpu } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadText } from "@/components/kit/data-table";
import { cn } from "@/lib/utils";
import type { GeneratedReport } from "@/lib/types";

export const SYNTHETIC_MEDIA_LABEL = "Synthetic assessment asset — not a real field photograph or media publication.";

/** Escape Markdown/HTML control characters so exported text can never become live links or markup. */
export function mdEscape(s: string): string {
  return s.replace(/[\\`*_[\]<>#|]/g, (c) => `\\${c}`);
}

export function reportToMarkdown(r: GeneratedReport): string {
  const lines: string[] = [`# ${r.title}`, "", `_${r.subtitle}_`, ""];
  lines.push(
    `> Generated ${new Date(r.meta.generatedAt).toLocaleString("en-IN")} · ${r.meta.mode === "llm" ? `LLM narrative (${r.meta.provider}${r.meta.model ? `, ${r.meta.model}` : ""}), validated against facts` : "Deterministic template narrative (no LLM)"} · All data synthetic.`,
    "",
  );
  for (const s of r.sections) {
    lines.push(`## ${s.heading}`, "");
    for (const p of s.paragraphs) lines.push(`${mdEscape(p.text)}${p.factIds.length ? ` (facts: ${p.factIds.join(", ")})` : ""}`, "");
  }
  if (r.evidence.length) {
    lines.push("## Supporting evidence", "");
    for (const e of r.evidence) lines.push(`- **${e.recordId}** — ${e.title} (${e.recordType}, ${e.district}, ${e.month}) · \`${e.relativePath}\` · ${SYNTHETIC_MEDIA_LABEL}`);
    lines.push("");
  }
  lines.push("## Verified computed facts", "", "| ID | Fact | Value | Source | Calculation |", "|---|---|---|---|---|");
  for (const f of r.facts) lines.push(`| ${f.id} | ${mdEscape(f.label)} | ${mdEscape(f.display)} | ${mdEscape(f.source)} | ${mdEscape(f.calculation)} |`);
  return lines.join("\n");
}

function ModeBadge({ report }: { report: GeneratedReport }) {
  const llm = report.meta.mode === "llm";
  return (
    <span data-testid="report-mode" className={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset", llm ? "bg-violet-50 text-violet-800 ring-violet-200" : "bg-slate-100 text-slate-700 ring-slate-200")}>
      {llm ? <Sparkles className="size-3.5" /> : <Cpu className="size-3.5" />}
      {llm ? `AI-generated narrative · ${report.meta.provider}` : "Deterministic narrative · no LLM"}
    </span>
  );
}

export function ReportView({ report, fileStem }: { report: GeneratedReport; fileStem: string }) {
  const [focus, setFocus] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const factIndex = new Map(report.facts.map((f) => [f.id, f]));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reportToMarkdown(report));
      setCopied(true);
      toast.success("Report copied as Markdown");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Clipboard unavailable — use Download instead");
    }
  };

  return (
    <div className="space-y-4" data-testid="report-view">
      <div className="no-print flex flex-wrap items-center gap-2">
        <ModeBadge report={report} />
        {report.meta.validation.passed || report.meta.mode === "deterministic" ? (
          <span className="inline-flex items-center gap-1 text-xs text-[#0b6b1c]">
            <ShieldCheck className="size-3.5" /> {report.meta.mode === "llm" ? `Passed fact validation (${report.meta.validation.attempts} attempt${report.meta.validation.attempts > 1 ? "s" : ""})` : "Built directly from verified facts"}
          </span>
        ) : null}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={copy} data-testid="copy-report">
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Copy
          </Button>
          <Button size="sm" variant="outline" onClick={() => downloadText(`${fileStem}.md`, reportToMarkdown(report), "text/markdown")}>
            <FileText className="size-3.5" /> Markdown
          </Button>
          <Button size="sm" variant="outline" onClick={() => downloadText(`${fileStem}.json`, JSON.stringify(report, null, 2), "application/json")}>
            <FileJson className="size-3.5" /> JSON
          </Button>
          <Button size="sm" onClick={() => window.print()}>
            <Printer className="size-3.5" /> Print / PDF
          </Button>
        </div>
      </div>
      {report.meta.fallbackReason && report.meta.mode === "deterministic" && report.meta.validation.attempts > 0 ? (
        <div className="no-print flex gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="status">
          <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
          <span>
            The AI narrative was rejected by the guardrails and replaced with the deterministic version. Reason: {report.meta.fallbackReason}
          </span>
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-5">
        <article className="print-full rounded-lg border bg-card p-5 xl:col-span-3" aria-label="Report narrative">
          <header className="mb-4 border-b pb-3">
            <h2 className="text-lg font-semibold">{report.title}</h2>
            <p className="text-xs text-muted-foreground">{report.subtitle}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {report.meta.mode === "llm" ? "Generated narrative (AI), validated against the fact panel." : "Deterministic narrative generated from the fact panel (no LLM)."} Bracketed IDs cite the verified facts. All data is synthetic.
            </p>
          </header>
          <div className="space-y-4">
            {report.sections.map((s) => (
              <section key={s.key} className="print-break">
                <h3 className="mb-1 text-sm font-semibold text-foreground">{s.heading}</h3>
                {s.paragraphs.map((p, i) => (
                  <p key={i} className="mb-1.5 text-sm leading-relaxed text-foreground/90">
                    {p.text}{" "}
                    {p.factIds.map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setFocus(id)}
                        title={factIndex.get(id)?.label}
                        className={cn("mx-0.5 rounded bg-muted px-1 font-mono text-[10px] text-muted-foreground align-middle hover:bg-accent hover:text-accent-foreground", focus === id && "bg-teal-100 text-teal-900")}
                      >
                        {id}
                      </button>
                    ))}
                  </p>
                ))}
              </section>
            ))}
          </div>
          {report.evidence.length ? (
            <section className="print-break mt-5 border-t pt-3">
              <h3 className="mb-2 text-sm font-semibold">Supporting evidence</h3>
              <ul className="space-y-1 text-xs text-muted-foreground">
                {report.evidence.map((e) => (
                  <li key={e.recordId}>
                    <span className="font-mono text-foreground">{e.recordId}</span> — {e.title} · {e.relativePath} · <em>{SYNTHETIC_MEDIA_LABEL}</em>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </article>

        <aside className="print-break rounded-lg border bg-card xl:col-span-2" aria-label="Report source panel">
          <header className="border-b px-4 py-3">
            <h3 className="text-sm font-semibold">Source panel — verified computed facts</h3>
            <p className="text-xs text-muted-foreground">Every number in the narrative must appear here. Click a citation to highlight it.</p>
          </header>
          <div className="max-h-[720px] overflow-auto">
            <table className="w-full text-xs" data-testid="fact-table">
              <thead className="sticky top-0 bg-muted text-muted-foreground">
                <tr>
                  <th className="px-3 py-1.5 text-left font-medium">ID</th>
                  <th className="px-3 py-1.5 text-left font-medium">Fact · value</th>
                  <th className="px-3 py-1.5 text-left font-medium">Source · calculation</th>
                </tr>
              </thead>
              <tbody>
                {report.facts.map((f) => (
                  <tr key={f.id} id={`fact-${f.id}`} className={cn("border-t align-top", focus === f.id && "bg-teal-50")} ref={(el) => { if (el && focus === f.id) el.scrollIntoView({ block: "nearest" }); }}>
                    <td className="px-3 py-1.5 font-mono">{f.id}</td>
                    <td className="px-3 py-1.5">
                      <div className="text-muted-foreground">{f.label}</div>
                      <div className="font-medium text-foreground">{f.display}</div>
                    </td>
                    <td className="px-3 py-1.5 text-muted-foreground">
                      <div>{f.source}</div>
                      <div className="mt-0.5 font-mono text-[10.5px]">{f.calculation}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </aside>
      </div>
    </div>
  );
}
