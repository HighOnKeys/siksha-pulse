/** Upper bound for the LLM path; the narrative service falls back well before this (AI_TIMEOUT_MS budget). */
export const maxDuration = 60;

import { getDataset } from "@/lib/data/store";
import { buildReviewSummary, normalizeFilters } from "@/lib/services/program";
import { buildReviewSpec } from "@/lib/ai/facts";
import { generateNarrative } from "@/lib/ai/narrative";
import { getProvider } from "@/lib/ai/provider";
import { ReviewRequestSchema } from "@/lib/ai/schemas";
import { parseJsonBody, withErrors } from "@/lib/services/http";
import type { GeneratedReport } from "@/lib/types";

/** POST /api/review/narrative { month, district?, useAI? } */
export const POST = withErrors(async (req: Request) => {
  const body = await parseJsonBody(req, ReviewRequestSchema);
  if (!body.ok) return body.res;
  const ds = getDataset();
  const filters = normalizeFilters(ds, { month: body.data.month, district: body.data.district });
  const spec = buildReviewSpec(buildReviewSummary(ds, filters));
  const { sections, meta } = await generateNarrative(spec, getProvider(), { useAI: body.data.useAI });
  const report: GeneratedReport = { kind: "review", title: spec.title, subtitle: spec.subtitle, facts: spec.facts, sections, evidence: [], meta };
  return Response.json(report);
});
