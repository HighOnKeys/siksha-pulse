import { validateNarrative } from "./guardrails";
import type { NarrativeSpec } from "./facts";
import type { AIProvider } from "./provider";
import type { GenerationMeta, NarrativeSection } from "@/lib/types";

export const SYSTEM_PROMPT = `You write report-ready narrative for an education program monitoring team.
You are given a JSON payload of VERIFIED FACTS computed by deterministic code. Your only job is to communicate those facts clearly.

Rules (all mandatory):
1. Use only the supplied facts. Every sentence containing a number must cite the fact ids it uses in "factIds".
2. Copy numbers exactly as they appear in a fact's "display" value. Never compute, round differently, estimate or introduce new numbers.
3. Never invent achievements, districts, blocks, donors, financial values, milestones, evidence or dates.
4. Never state or imply causation (do not write "due to", "led to", "resulted in", "because of", "caused", "drove", "thanks to"). Month-over-month changes are descriptive only.
5. Evidence and media assets are SYNTHETIC assessment assets. Say so; never describe them as real photographs, real news coverage or external validation.
6. Recommendations may only restate the follow-ups present in the facts.
7. If a fact says data is missing or not available, say so plainly.
8. Produce exactly the requested sections, with the given keys and headings, in the given order. 1–3 short paragraphs each. Professional, neutral tone. No markdown.
Return JSON only, matching the schema.`;

export function buildUserPrompt(spec: NarrativeSpec, issues?: string[]): string {
  const payload = {
    reportType: spec.kind,
    title: spec.title,
    sections: spec.sectionPlan,
    facts: spec.facts.map((f) => ({ id: f.id, label: f.label, display: f.display, calculation: f.calculation })),
    allowedNames: spec.allowedEntities.filter((e) => !e.includes("/")),
  };
  let s = `Write the narrative for this payload.\n\n${JSON.stringify(payload, null, 1)}`;
  if (issues?.length) s += `\n\nYour previous attempt failed validation. Fix these issues:\n- ${issues.slice(0, 12).join("\n- ")}`;
  return s;
}

/**
 * Deterministic facts → (optional) LLM narrative → guardrail validation →
 * one retry with the validation errors → deterministic fallback.
 */
export async function generateNarrative(
  spec: NarrativeSpec,
  provider: AIProvider | null,
  opts: { useAI?: boolean; now?: Date } = {},
): Promise<{ sections: NarrativeSection[]; meta: GenerationMeta }> {
  const generatedAt = (opts.now ?? new Date()).toISOString();
  const ctx = { facts: spec.facts, requiredSectionKeys: spec.sectionPlan.map((s) => s.key), allowedEntities: spec.allowedEntities };

  const deterministic = () => {
    const self = validateNarrative({ sections: spec.deterministic }, ctx);
    return { sections: spec.deterministic, selfIssues: self.issues };
  };

  if (!provider || opts.useAI === false) {
    const d = deterministic();
    return {
      sections: d.sections,
      meta: {
        mode: "deterministic",
        provider: "template",
        fallbackReason: !provider ? "AI not configured" : "AI generation not requested",
        validation: { passed: d.selfIssues.length === 0, issues: d.selfIssues, attempts: 0 },
        generatedAt,
      },
    };
  }

  let issues: string[] = [];
  let attempts = 0;
  for (let attempt = 1; attempt <= 2; attempt++) {
    attempts = attempt;
    try {
      const raw = await provider.generateJSON(SYSTEM_PROMPT, buildUserPrompt(spec, attempt > 1 ? issues : undefined));
      const v = validateNarrative(raw, ctx);
      if (v.ok) {
        // Preserve the requested order.
        const order = ctx.requiredSectionKeys;
        const sections = [...v.output.sections].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
        return { sections, meta: { mode: "llm", provider: provider.id, model: provider.model, validation: { passed: true, issues: [], attempts }, generatedAt } };
      }
      issues = v.issues;
    } catch (e) {
      issues = [`Provider error: ${e instanceof Error ? e.message : String(e)}`];
      if (attempt === 1 && /declined|401|403|authentication/i.test(issues[0])) break; // not retryable
    }
  }
  const d = deterministic();
  return {
    sections: d.sections,
    meta: {
      mode: "deterministic",
      provider: "template",
      model: provider.model,
      fallbackReason: `LLM output rejected after ${attempts} attempt(s): ${issues.slice(0, 4).join(" | ")}`,
      validation: { passed: false, issues, attempts },
      generatedAt,
    },
  };
}
