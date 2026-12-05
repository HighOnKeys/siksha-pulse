import { it, expect } from "vitest";
import { loadDataset } from "./helpers";
import { buildGrantSpec, buildReviewSpec } from "@/lib/ai/facts";
import { validateNarrative } from "@/lib/ai/guardrails";
import { getGrantBundle } from "@/lib/grants/compute";
import { buildReviewSummary, normalizeFilters } from "@/lib/services/program";
it("every deterministic grant (9) and review (3 months × 39 scopes) narrative passes the guardrails", () => {
  const ds = loadDataset(); const fails: string[] = [];
  for (const p of ds.grants.profiles) for (const m of ds.months) {
    const b = getGrantBundle(ds.grants, ds.records, p.grantId, m); if (!b) continue;
    const spec = buildGrantSpec(b, ds.records, ds.months, m);
    const v = validateNarrative({ sections: spec.deterministic }, { facts: spec.facts, requiredSectionKeys: spec.sectionPlan.map(s=>s.key), allowedEntities: spec.allowedEntities });
    if (!v.ok) fails.push(`${p.grantId} ${m}: ${v.issues.join(" | ")}`);
  }
  for (const m of ds.months) for (const d of [undefined, ...ds.districts]) {
    const spec = buildReviewSpec(buildReviewSummary(ds, normalizeFilters(ds, { month: m, district: d })));
    const v = validateNarrative({ sections: spec.deterministic }, { facts: spec.facts, requiredSectionKeys: spec.sectionPlan.map(s=>s.key), allowedEntities: spec.allowedEntities });
    if (!v.ok) fails.push(`review ${m} ${d}: ${v.issues.join(" | ")}`);
  }
  expect(fails.slice(0,5)).toEqual([]);
});
