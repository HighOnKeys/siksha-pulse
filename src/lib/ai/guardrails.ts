import { NarrativeOutputSchema, type NarrativeOutput } from "./schemas";
import type { ReportSourceFact } from "@/lib/types";

/**
 * Output validation for generated narratives. Runs on LLM output AND on the
 * deterministic generator (as a self-check). A narrative passes only if:
 *  1. it matches the JSON schema and contains each requested section key exactly once;
 *  2. every paragraph cites ≥ 1 fact id, and every cited id exists;
 *  3. every number in a paragraph matches (at its written precision) a number in a fact
 *     THAT PARAGRAPH CITES — with compatible unit (%, pp, units) and sign/direction;
 *  4. numbers written as words, and multiplicative/superlative claims, appear only when a
 *     cited fact says so;
 *  5. districts, donors, blocks, schools, IDs and dates mentioned all occur in the fact set;
 *  6. it contains no causal claims, no claims that synthetic media is real, and no
 *     markup/links that could become live in Markdown/HTML exports.
 * Section headings are never taken from the LLM (the caller uses the planned headings).
 */

export const CAUSAL_PATTERNS: RegExp[] = [
  /\bcaus(ed|es|ing)\b/i,
  /\bled to\b/i,
  /\bleading to\b/i,
  /\bresult(ed|s|ing)? in\b/i,
  /\bas a result\b/i,
  /\bdue to\b/i,
  /\bbecause\b/i,
  /\bowing to\b/i,
  /\bthanks to\b/i,
  /\bdr(o|i)ve[ns]?\b/i,
  /\bdriven by\b/i,
  /\battribut(able|ed|es|ing) to\b/i,
  /\bcontribut(ed|es|ing) to\b/i,
  /\bboost(ed|s|ing)?\b/i,
  /\bspurr?(ed|ing)?\b/i,
  /\bfuel(l)?(ed|ing)\b/i,
  /\bhelped\b/i,
  /\benabled\b/i,
  /\bconsequently\b/i,
  /\btherefore\b/i,
  /\bimpact of\b/i,
  /\beffect of\b/i,
];

export const MEDIA_REALITY_PATTERNS: RegExp[] = [
  /\b(real|genuine|authentic|actual) (field )?(photo|photograph|image|picture|news|media|article|coverage|footage)/i,
  /\b(press|media|news) (coverage|reports?)\b/i,
  /\b(featured|covered|reported|praised) (in|by) (the )?(press|media|news|newspapers?)\b/i,
  /\bthe press\b/i,
  /\bnewspapers?\b/i,
  /\b[A-Z][a-z]+ (Times|Post|Express|Herald|Tribune|Chronicle)\b/,
  /\bexternal(ly)? validat/i,
  /\bindependently verified\b/i,
];

/** Exact disclaimer phrases that legitimately contain "real … photograph" wording. */
const DISCLAIMERS: RegExp[] = [
  /synthetic assessment asset — not a real field photograph or media publication\.?/gi,
  /\bnot (a )?real (field )?(photographs?|images?|media)( or (a )?media publications?)?/gi,
];

/** Numbers written as words, multiplicative and superlative claims. Allowed only if a cited fact uses the word. */
const WORD_CLAIMS =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|hundreds?|thousands?|lakhs?|crores?|millions?|dozens?|twice|double[ds]?|doubling|triple[ds]?|tripling|quadrupled?|halved?|halving|highest|lowest|best|worst|record|unprecedented|ever)\b/gi;

const MARKUP = [/<\s*\/?\s*[a-z!]/i, /\]\s*\(/, /javascript:/i, /\bhttps?:\/\//i, /```/];

const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec";

export interface GuardrailContext {
  facts: ReportSourceFact[];
  requiredSectionKeys: string[];
  allowedEntities: string[];
}

type Unit = "%" | "pp" | "units" | "rate" | "";
interface Candidate {
  value: number; // absolute value
  sign: 1 | -1 | 0; // 0 = unsigned / unknown
  unit: Unit;
}

const NUM = /([+\-−])?(\d[\d,]*(?:\.\d+)?)(\s*(?:%|pp\b|percentage points?\b|units?\b))?/g;

function unitOf(suffix: string | undefined): Unit {
  if (!suffix) return "";
  const s = suffix.trim().toLowerCase();
  if (s === "%") return "%";
  if (s.startsWith("pp") || s.startsWith("percentage")) return "pp";
  if (s.startsWith("unit")) return "units";
  return "";
}

function tokens(text: string) {
  const out: { raw: string; value: number; decimals: number; sign: 1 | -1 | 0; unit: Unit; index: number }[] = [];
  for (const m of text.matchAll(NUM)) {
    const digits = m[2].replace(/,/g, "");
    const value = Number(digits);
    if (!Number.isFinite(value)) continue;
    const decimals = digits.includes(".") ? digits.split(".")[1].length : 0;
    // A leading hyphen right after a letter/digit is a joiner ("SYN-302"), not a sign.
    const prev = m.index ? text[m.index - 1] : " ";
    const sign = m[1] === "+" ? 1 : m[1] && !/[\w]/.test(prev) ? -1 : 0;
    out.push({ raw: m[0].trim(), value, decimals, sign, unit: unitOf(m[3]), index: m.index ?? 0 });
  }
  return out;
}

function candidatesFor(facts: ReportSourceFact[]): Candidate[] {
  const c: Candidate[] = [];
  for (const f of facts) {
    const shown = [f.display, f.label, f.calculation].flatMap((src) => tokens(src));
    for (const t of shown) c.push({ value: t.value, sign: t.sign, unit: t.unit });
    if (typeof f.value === "number" && Number.isFinite(f.value)) {
      const v = Math.abs(f.value);
      const sign = f.value > 0 ? 1 : f.value < 0 ? -1 : 0;
      // Fractions (0.935) are only ever written as percentages/pp — never as raw decimals.
      if (v <= 1.5 && !Number.isInteger(f.value)) c.push({ value: v * 100, sign, unit: "rate" });
      // Counts keep the unit they are displayed with ("96 units"), so they cannot be re-labelled as %.
      else c.push({ value: v, sign, unit: shown.find((t) => t.value === v)?.unit ?? "" });
    }
  }
  return c;
}

function roundTo(v: number, d: number) {
  const p = 10 ** d;
  return Math.round((v + Number.EPSILON) * p) / p;
}

/** Unitless text may match anything; a written unit must match the fact's unit (rates match % or pp). */
function unitCompatible(textUnit: Unit, cand: Unit) {
  if (!textUnit) return true;
  if (textUnit === "%" || textUnit === "pp") return cand === textUnit || cand === "rate";
  return textUnit === cand;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Remove substrings whose digits are identifiers, not quantities — only exact, known identifiers. */
function stripIdentifiers(text: string, entities: string[], factIds: string[]): string {
  let t = text;
  for (const e of [...entities].sort((a, b) => b.length - a.length)) if (e) t = t.split(e).join(" ");
  for (const id of [...factIds].sort((a, b) => b.length - a.length)) t = t.replace(new RegExp(`(?<![\\w-])${escapeRe(id)}(?![\\w-])`, "g"), " ");
  return t
    .replace(/\b\d{4}-\d{2}(-\d{2})?\b/g, " ") // dates (validated separately)
    .replace(new RegExp(`\\b(${MONTHS})\\s+\\d{4}\\b`, "g"), " ")
    .replace(/\b(Class|Classes|Grade|Grades)\s+[6-8](?:\s*(?:,|and|&|to|–|-)\s*[6-8](?!\d))*(?!\d)/gi, " ")
    .replace(/\bP[1-4]\b/g, " ");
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
  const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
  if (dup.length) issues.push(`Duplicate section(s): ${[...new Set(dup)].join(", ")}.`);

  const factById = new Map(ctx.facts.map((f) => [f.id, f]));
  const factIds = [...factById.keys()];
  const factText = ctx.facts.map((f) => `${f.label} ${f.display} ${f.calculation} ${f.source}`).join(" \n ");
  // Only entities that actually occur in the fact set are mentionable (scopes a district review to its district).
  const scopedEntities = ctx.allowedEntities.filter((e) => e && factText.includes(e));
  const entitySet = new Set(scopedEntities);

  for (const s of out.sections) {
    for (const [pi, p] of s.paragraphs.entries()) {
      const where = `${s.key}[${pi}]`;
      const text = p.text;
      for (const id of p.factIds) if (!factById.has(id)) issues.push(`${where}: cites unknown fact id ${id}.`);
      const cited = p.factIds.map((id) => factById.get(id)).filter((f): f is ReportSourceFact => !!f);
      if (cited.length === 0) issues.push(`${where}: every paragraph must cite at least one fact id.`);
      const citedText = cited.map((f) => `${f.label} ${f.display} ${f.calculation}`).join(" \n ").toLowerCase();

      // Markup / links
      for (const re of MARKUP) if (re.test(text)) issues.push(`${where}: markup or links are not allowed (“${text.match(re)![0]}”).`);

      // Dates, IDs, school names and codes must come from the fact set.
      for (const d of text.match(new RegExp(`\\b\\d{4}-\\d{2}(-\\d{2})?\\b|\\b(${MONTHS})\\s+\\d{4}\\b`, "g")) ?? [])
        if (!factText.includes(d)) issues.push(`${where}: date “${d}” does not occur in the facts.`);
      for (const id of text.match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g) ?? []) if (!factText.includes(id)) issues.push(`${where}: identifier “${id}” does not occur in the facts.`);
      for (const code of text.match(/\bSYN-\d+-[A-Z]+\b/g) ?? []) if (!factText.includes(code)) issues.push(`${where}: school code “${code}” does not occur in the facts.`);
      for (const sch of text.match(/\bSchool [A-Z]{2,}\b/g) ?? []) if (!factText.includes(sch)) issues.push(`${where}: “${sch}” does not occur in the facts.`);
      for (const blk of text.match(/\bBlock\s+\d+\b/gi) ?? []) if (!entitySet.has(blk) && !factText.includes(blk)) issues.push(`${where}: “${blk}” does not occur in the facts.`);

      // Districts and donors (singular/plural, lists, "X district" form).
      const named: string[] = [];
      for (const m of text.matchAll(/\b([Dd]istricts?|[Dd]onors?)\s+([A-Z]{1,3}\b(?:\s*(?:,|and|&|or)\s*[A-Z]{1,3}\b)*)/g)) {
        const kind = m[1].toLowerCase().startsWith("district") ? "District" : "Donor";
        for (const n of m[2].split(/\s*(?:,|and|&|or)\s*/)) if (n) named.push(`${kind} ${n}`);
      }
      for (const m of text.matchAll(/\b([A-Z]{1,3})\s+[Dd]istricts?\b/g)) if (m[1] !== "PBL") named.push(`District ${m[1]}`);
      for (const n of new Set(named)) if (!entitySet.has(n)) issues.push(`${where}: mentions “${n}”, which is not in the facts for this report.`);

      // Numbers: must match a CITED fact at the written precision, with compatible unit and sign.
      const body = stripIdentifiers(text, scopedEntities, factIds);
      const cands = candidatesFor(cited);
      for (const t of tokens(body)) {
        const hits = cands.filter((c) => Math.abs(roundTo(c.value, t.decimals) - t.value) < 1e-9 && unitCompatible(t.unit, c.unit));
        if (!hits.length) {
          issues.push(`${where}: number “${t.raw}” does not match any fact cited by this paragraph.`);
          continue;
        }
        if (t.sign !== 0 && hits.every((h) => h.sign !== 0 && h.sign !== t.sign)) issues.push(`${where}: “${t.raw}” has the opposite sign to the cited fact.`);
        // Direction words just before the number must agree with the fact's sign.
        const before = body.slice(Math.max(0, t.index - 40), t.index).toLowerCase();
        const up = /\b(rose|risen|rise|increased?|increasing|improved?|improving|gained?|grew|grown|up|higher)\b[^.]*$/.test(before);
        const down = /\b(fell|fallen|fall|decreased?|decreasing|declined?|declining|dropped|drop|down|lower|worsened)\b[^.]*$/.test(before);
        if (up !== down) {
          const dir = up ? 1 : -1;
          if (hits.every((h) => h.sign !== 0 && h.sign !== dir)) issues.push(`${where}: describes “${t.raw}” as ${up ? "an increase" : "a decrease"}, but the cited fact has the opposite direction.`);
        }
      }

      // Number words, multiplicative and superlative claims need a cited fact using the same word.
      for (const w of new Set((text.match(WORD_CLAIMS) ?? []).map((x) => x.toLowerCase())))
        if (!new RegExp(`\\b${w}\\b`).test(citedText)) issues.push(`${where}: “${w}” is a quantitative claim not stated by the cited facts.`);

      // Causal language and media-reality claims.
      for (const re of CAUSAL_PATTERNS) if (re.test(text)) issues.push(`${where}: causal language (“${text.match(re)![0]}”) is not allowed.`);
      let mediaText = text;
      for (const d of DISCLAIMERS) mediaText = mediaText.replace(d, " ");
      for (const re of MEDIA_REALITY_PATTERNS) if (re.test(mediaText)) issues.push(`${where}: presents synthetic media as real-world validation (“${mediaText.match(re)![0]}”).`);
    }
  }
  return issues.length ? { ok: false, issues } : { ok: true, output: out, issues: [] };
}
