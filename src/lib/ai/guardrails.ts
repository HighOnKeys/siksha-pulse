import { NarrativeOutputSchema, type NarrativeOutput } from "./schemas";
import type { ReportSourceFact } from "@/lib/types";

/**
 * Output validation for generated narratives. Runs on LLM output AND on the
 * deterministic generator (as a self-check). A narrative passes only if:
 *  1. it matches the JSON schema,
 *  2. it contains exactly the requested section keys,
 *  3. every cited fact id exists,
 *  4. every number in the text matches a number in the fact payload,
 *  5. every district / donor label mentioned is in the allowed entity list,
 *  6. it contains no causal claims and no claims that synthetic media is real.
 */

export const CAUSAL_PATTERNS: RegExp[] = [
  /\bcaused\b/i,
  /\bcauses\b/i,
  /\bled to\b/i,
  /\bleading to\b/i,
  /\bresult(ed|s)? in\b/i,
  /\bas a result of\b/i,
  /\bdue to\b/i,
  /\bbecause of\b/i,
  /\bthanks to\b/i,
  /\bdrove\b/i,
  /\bdriven by\b/i,
  /\battributable to\b/i,
  /\bimpact of the (program|grant|intervention)\b/i,
];

export const MEDIA_REALITY_PATTERNS: RegExp[] = [
  /\b(real|genuine|authentic|actual) (field )?(photo|photograph|image|news|media|article|coverage)/i,
  /\b(press|media|news) (coverage|reports?) (confirm|show|prove|validate)/i,
  /\bexternal(ly)? validat/i,
  /\bindependently verified\b/i,
];

export interface GuardrailContext {
  facts: ReportSourceFact[];
  requiredSectionKeys: string[];
  allowedEntities: string[];
}

function allowedNumbers(facts: ReportSourceFact[]): number[] {
  const nums = new Set<number>();
  const add = (n: number) => {
    if (Number.isFinite(n)) {
      nums.add(n);
      nums.add(Math.abs(n));
    }
  };
  for (const f of facts) {
    if (typeof f.value === "number") {
      add(f.value);
      if (Math.abs(f.value) <= 1.5) add(f.value * 100);
    }
    for (const src of [f.display, f.label]) {
      for (const tok of src.match(/-?\d[\d,]*(\.\d+)?/g) ?? []) add(Number(tok.replace(/,/g, "")));
    }
  }
  return [...nums];
}

/** Remove substrings whose digits are identifiers, not quantities. */
function stripIdentifiers(text: string, entities: string[]): string {
  let t = text;
  for (const e of [...entities].sort((a, b) => b.length - a.length)) if (e) t = t.split(e).join(" ");
  return t
    .replace(/\b[A-Z]+(_[A-Z0-9]+)+\b/g, " ") // GRANT_AA_2025, MEDIA_AA_01
    .replace(/\b\d{4}-\d{2}(-\d{2})?\b/g, " ") // dates
    .replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\s+\d{4}\b/g, " ")
    .replace(/\b(Class|Classes|Grade|Block|P)\s?\d+(\s*(,|and|&)\s*\d+)*\b/gi, " ")
    .replace(/\[[^\]]*\]/g, " "); // inline citations like [F12]
}

export function validateNarrative(raw: unknown, ctx: GuardrailContext): { ok: true; output: NarrativeOutput; issues: string[] } | { ok: false; issues: string[] } {
  const parsed = NarrativeOutputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, issues: parsed.error.issues.slice(0, 8).map((i) => `Schema: ${i.path.join(".")} ${i.message}`) };
  }
  const out = parsed.data;
  const issues: string[] = [];
  const keys = out.sections.map((s) => s.key);
  for (const k of ctx.requiredSectionKeys) if (!keys.includes(k)) issues.push(`Missing required section “${k}”.`);
  for (const k of keys) if (!ctx.requiredSectionKeys.includes(k)) issues.push(`Unexpected section “${k}”.`);

  const factIds = new Set(ctx.facts.map((f) => f.id));
  const nums = allowedNumbers(ctx.facts);
  const entitySet = new Set(ctx.allowedEntities);

  for (const s of out.sections) {
    for (const [pi, p] of s.paragraphs.entries()) {
      const where = `${s.key}[${pi}]`;
      for (const id of p.factIds) if (!factIds.has(id)) issues.push(`${where}: cites unknown fact id ${id}.`);
      const body = stripIdentifiers(p.text, ctx.allowedEntities);
      for (const tok of body.match(/-?\d[\d,]*(\.\d+)?/g) ?? []) {
        const v = Number(tok.replace(/,/g, ""));
        if (!Number.isFinite(v)) continue;
        const okNum = nums.some((a) => Math.abs(a - v) <= 0.051 || Math.abs(Math.abs(a) - Math.abs(v)) <= 0.051);
        if (!okNum) issues.push(`${where}: number “${tok}” is not present in the fact payload.`);
      }
      if (/\d/.test(body.replace(/[^\d]/g, "")) && p.factIds.length === 0) issues.push(`${where}: states figures without citing any fact id.`);
      for (const m of p.text.match(/\b(District|Donor) [A-Z]{1,3}\b/g) ?? []) {
        if (!entitySet.has(m)) issues.push(`${where}: mentions “${m}”, which is not in the supplied facts.`);
      }
      for (const re of CAUSAL_PATTERNS) if (re.test(p.text)) issues.push(`${where}: causal language (“${p.text.match(re)![0]}”) is not allowed.`);
      for (const re of MEDIA_REALITY_PATTERNS) {
        const hit = re.exec(p.text);
        // Allow explicit disclaimers such as "not real field photographs".
        if (hit && !/\b(not|never|no)\b[\w\s,]{0,12}$/i.test(p.text.slice(Math.max(0, hit.index - 16), hit.index)))
          issues.push(`${where}: presents synthetic media as real-world validation.`);
      }
    }
  }
  return issues.length ? { ok: false, issues } : { ok: true, output: out, issues: [] };
}
