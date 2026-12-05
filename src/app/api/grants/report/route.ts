/** Upper bound for the LLM path; the narrative service falls back well before this (AI_TIMEOUT_MS budget). */
export const maxDuration = 60;

import { getDataset } from "@/lib/data/store";
import { getGrantBundle } from "@/lib/grants/compute";
import { buildGrantSpec } from "@/lib/ai/facts";
import { generateNarrative } from "@/lib/ai/narrative";
import { getProvider } from "@/lib/ai/provider";
import { GrantReportRequestSchema } from "@/lib/ai/schemas";
import { jsonError, parseJsonBody, withErrors } from "@/lib/services/http";
import type { GeneratedReport } from "@/lib/types";

/** POST /api/grants/report { grantId, month, useAI? } → report with facts, narrative and evidence. */
export const POST = withErrors(async (req: Request) => {
  const body = await parseJsonBody(req, GrantReportRequestSchema);
  if (!body.ok) return body.res;
  const ds = getDataset();
  const { grantId, month, useAI } = body.data;
  const bundle = getGrantBundle(ds.grants, ds.records, grantId, month);
  if (!bundle) return jsonError(404, `Unknown grant “${grantId}”`);
  if (!bundle.months.includes(month)) return jsonError(404, `No grant data for ${grantId} in ${month}`);
  const spec = buildGrantSpec(bundle, ds.records, ds.months, month);
  const { sections, meta } = await generateNarrative(spec, getProvider(), { useAI });
  const report: GeneratedReport = { kind: "grant", title: spec.title, subtitle: spec.subtitle, facts: spec.facts, sections, evidence: bundle.evidence.thisMonth, meta };
  return Response.json(report);
});
