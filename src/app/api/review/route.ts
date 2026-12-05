import type { NextRequest } from "next/server";
import { getDataset } from "@/lib/data/store";
import { buildReviewSummary, normalizeFilters } from "@/lib/services/program";
import { withErrors } from "@/lib/services/http";

/** GET /api/review?month=2025-09&district=District%20J — structured, deterministic review summary. */
export const GET = withErrors((req: NextRequest) => {
  const ds = getDataset();
  const sp = req.nextUrl.searchParams;
  const filters = normalizeFilters(ds, { month: sp.get("month") ?? undefined, district: sp.get("district") ?? undefined });
  const summary = buildReviewSummary(ds, filters);
  // Drop heavy table payloads the review UI does not need.
  const { view, sections } = summary;
  return Response.json({
    filters: view.filters,
    scopeLabel: view.scopeLabel,
    previousMonth: view.previousMonth,
    metrics: view.metrics,
    comparison: view.comparison,
    risk: view.risk,
    insights: view.insights,
    options: view.options,
    sections,
  });
});
