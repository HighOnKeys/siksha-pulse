/** Upper bound for the LLM path; the narrative service falls back well before this (AI_TIMEOUT_MS budget). */
export const maxDuration = 60;

import { getDataset } from "@/lib/data/store";
import { answerQuestion } from "@/lib/assistant/router";
import { generateNarrative } from "@/lib/ai/narrative";
import { getProvider } from "@/lib/ai/provider";
import { AssistantRequestSchema } from "@/lib/ai/schemas";
import { parseJsonBody, withErrors } from "@/lib/services/http";
import type { NarrativeSpec } from "@/lib/ai/facts";
import type { GenerationMeta } from "@/lib/types";

/**
 * POST /api/assistant { question, month?, useAI? }
 * Deterministic intent routing + retrieval from application services. When AI is
 * enabled the LLM may only rephrase the retrieved statements (same guardrails).
 */
export const POST = withErrors(async (req: Request) => {
  const body = await parseJsonBody(req, AssistantRequestSchema);
  if (!body.ok) return body.res;
  const ds = getDataset();
  const answer = answerQuestion(ds, body.data.question, body.data.month);
  let meta: GenerationMeta = {
    mode: "deterministic",
    provider: "retrieval",
    validation: { passed: true, issues: [], attempts: 0 },
    generatedAt: new Date().toISOString(),
  };
  let paragraphs = answer.paragraphs;
  const provider = getProvider();
  if (answer.supported && provider && body.data.useAI) {
    const statements = answer.paragraphs.map((p, i) => ({ id: `ST${i + 1}`, category: "program" as const, label: "Retrieved statement", value: p, display: p, source: "SikshaPulse services", calculation: "Deterministic retrieval" }));
    const spec: NarrativeSpec = {
      kind: "review",
      title: answer.title,
      subtitle: "",
      facts: [...answer.facts, ...statements],
      sectionPlan: [{ key: "answer", heading: answer.title, guidance: `Answer the user's question concisely: “${body.data.question}”. Use only the statements and facts.` }],
      deterministic: [{ key: "answer", heading: answer.title, paragraphs: statements.map((s) => ({ text: s.display, factIds: [s.id] })) }],
      allowedEntities: [...ds.districts, ...Object.values(ds.blocksByDistrict).flat(), ...ds.grants.profiles.flatMap((p) => [p.grantId, p.donor, p.grantName])],
    };
    const r = await generateNarrative(spec, provider, { useAI: true });
    meta = r.meta;
    if (r.meta.mode === "llm") paragraphs = r.sections[0].paragraphs.map((p) => p.text);
  }
  return Response.json({ ...answer, paragraphs, meta });
});
