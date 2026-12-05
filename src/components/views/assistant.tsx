"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bot, Cpu, HelpCircle, SendHorizontal, Sparkles, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader, Notice } from "@/components/kit/section";
import { postJson } from "@/lib/client/use-api";
import { cn } from "@/lib/utils";
import type { GenerationMeta, ReportSourceFact } from "@/lib/types";

/** Kept in sync with SUGGESTED_QUESTIONS in src/lib/assistant/router.ts (server module). */
const SUGGESTED = [
  "Which districts have the largest evidence gaps?",
  "What changed between July and September?",
  "Which blocks require immediate attention?",
  "Explain why District AA is classified as it is",
  "Summarize September program performance",
  "Generate a grant reporting section for Grant BB",
  "What are the most important discussion points?",
];

interface Answer {
  intent: string;
  title: string;
  paragraphs: string[];
  facts: ReportSourceFact[];
  link?: { href: string; label: string };
  supported: boolean;
  meta: GenerationMeta;
}

type Turn = { id: number; question: string; answer?: Answer; error?: string };

function AnswerCard({ a }: { a: Answer }) {
  const [open, setOpen] = useState(false);
  const llm = a.meta.mode === "llm";
  return (
    <div className={cn("rounded-lg border bg-card p-4", !a.supported && "border-amber-200 bg-amber-50/60")} data-testid="assistant-answer">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">{a.title}</h3>
        {a.supported ? (
          <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset", llm ? "bg-violet-50 text-violet-800 ring-violet-200" : "bg-slate-100 text-slate-700 ring-slate-200")}>
            {llm ? <Sparkles className="size-3" /> : <Cpu className="size-3" />}
            {llm ? `AI-phrased · ${a.meta.provider}, validated` : "Retrieved from structured data · no LLM"}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
            <HelpCircle className="size-3" /> Not answerable from the dataset
          </span>
        )}
      </div>
      <div className="space-y-2 text-sm leading-relaxed">
        {a.paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
      {a.meta.fallbackReason && a.meta.validation.attempts > 0 && !llm ? (
        <p className="mt-2 text-xs text-amber-800">The AI rephrasing failed validation, so the retrieved answer is shown unchanged.</p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {a.link ? (
          <Link href={a.link.href} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
            {a.link.label} <ArrowRight className="size-3" />
          </Link>
        ) : null}
        {a.facts.length ? (
          <button type="button" onClick={() => setOpen((o) => !o)} className="text-xs text-muted-foreground underline-offset-2 hover:underline" data-testid="toggle-sources">
            {open ? "Hide" : "Show"} {a.facts.length} source fact{a.facts.length > 1 ? "s" : ""}
          </button>
        ) : null}
      </div>
      {open ? (
        <div className="mt-2 overflow-x-auto rounded-md border">
          <table className="w-full text-xs">
            <thead className="bg-muted text-muted-foreground">
              <tr>
                <th className="px-2 py-1 text-left font-medium">ID</th>
                <th className="px-2 py-1 text-left font-medium">Fact</th>
                <th className="px-2 py-1 text-left font-medium">Value</th>
                <th className="px-2 py-1 text-left font-medium">Calculation</th>
              </tr>
            </thead>
            <tbody>
              {a.facts.map((f) => (
                <tr key={f.id} className="border-t align-top">
                  <td className="px-2 py-1 font-mono">{f.id}</td>
                  <td className="px-2 py-1">{f.label}</td>
                  <td className="px-2 py-1 font-medium">{f.display}</td>
                  <td className="px-2 py-1 font-mono text-[10.5px] text-muted-foreground">{f.calculation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

export function AssistantViewClient() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [useAI, setUseAI] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    const id = nextId.current++;
    setTurns((t) => [...t, { id, question }]);
    setInput("");
    setBusy(true);
    try {
      const answer = await postJson<Answer>("/api/assistant", { question, useAI });
      setTurns((t) => t.map((x) => (x.id === id ? { ...x, answer } : x)));
    } catch (e) {
      setTurns((t) => t.map((x) => (x.id === id ? { ...x, error: e instanceof Error ? e.message : "Request failed" } : x)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Program Assistant"
        description="Ask questions about the program data. Answers are retrieved from the same deterministic services that power the dashboard — the assistant never computes numbers itself and says so when a question is outside the dataset."
      />
      <Notice className="mb-4">
        Scope: participation, evidence submission, attendance, risk status, district / block comparisons, July–September changes, grants. Not in the data: gender, learning outcomes, test scores, teacher details. All data is synthetic.
      </Notice>

      <div className="space-y-4" aria-live="polite">
        {turns.length === 0 ? (
          <div className="rounded-lg border bg-card p-4">
            <p className="mb-3 text-sm font-medium">Try a question</p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTED.map((q) => (
                <button key={q} type="button" onClick={() => ask(q)} className="rounded-full border bg-background px-3 py-1.5 text-left text-xs hover:border-primary hover:text-primary" data-testid="suggested-question">
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {turns.map((t) => (
          <div key={t.id} className="space-y-2">
            <div className="flex items-start justify-end gap-2">
              <p className="max-w-[80%] rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground">{t.question}</p>
              <User className="mt-2 size-4 shrink-0 text-muted-foreground" aria-hidden />
            </div>
            <div className="flex items-start gap-2">
              <Bot className="mt-3 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                {t.answer ? (
                  <AnswerCard a={t.answer} />
                ) : t.error ? (
                  <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">{t.error}</p>
                ) : (
                  <p className="rounded-lg border bg-card p-3 text-sm text-muted-foreground" role="status">Retrieving facts…</p>
                )}
              </div>
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form
        className="sticky bottom-0 mt-4 flex flex-col gap-2 border-t bg-background/95 py-3 backdrop-blur"
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
      >
        <div className="flex gap-2">
          <label htmlFor="assistant-input" className="sr-only">Question</label>
          <input
            id="assistant-input"
            data-testid="assistant-input"
            value={input}
            maxLength={500}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g. Which blocks require immediate attention?"
            className="h-9 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
          />
          <Button type="submit" disabled={busy || !input.trim()} data-testid="assistant-send">
            <SendHorizontal className="size-4" /> Ask
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" className="size-3.5 accent-[var(--primary)]" checked={useAI} onChange={(e) => setUseAI(e.target.checked)} />
            Let the AI provider rephrase answers (if configured; validated against the retrieved facts)
          </label>
          {turns.length ? (
            <button type="button" className="hover:underline" onClick={() => setTurns([])}>
              Clear conversation
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
