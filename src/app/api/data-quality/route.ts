import { getDataset } from "@/lib/data/store";
import { computeGrantFinance, recomputeGrantPerformance, reconcilePerformance } from "@/lib/grants/compute";
import { withErrors } from "@/lib/services/http";

/** GET /api/data-quality — import validation report plus grant reconciliation findings. */
export const GET = withErrors(() => {
  const ds = getDataset();
  const g = ds.grants;
  const finance = g.profiles.flatMap((p) =>
    [...new Set(g.finance.filter((r) => r.grant_id === p.grantId).map((r) => r.reporting_month))].sort().map((m) => {
      const f = computeGrantFinance(g.finance, p.grantId, m)!;
      return { grantId: p.grantId, month: m, approvedBudget: f.approvedBudget, cumulativeUtilized: f.cumulativeUtilized, rate: f.cumulativeUtilizationRate, warnings: f.warnings };
    }),
  );
  const performance = g.performance.map((p) => {
    const re = recomputeGrantPerformance(ds.records, p.coveredDistricts, p.month);
    const rows = reconcilePerformance(p, re.metrics);
    return { grantId: p.grantId, month: p.month, mismatches: rows.filter((r) => !r.matches) };
  });
  return Response.json({
    report: ds.report,
    grants: {
      counts: { grants: g.profiles.length, financeRows: g.finance.length, performanceRows: g.performance.length, evidenceAssets: g.evidence.length },
      errors: g.errors,
      finance,
      performance,
    },
  });
});
