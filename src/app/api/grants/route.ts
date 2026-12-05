import type { NextRequest } from "next/server";
import { getDataset } from "@/lib/data/store";
import { getGrantBundle } from "@/lib/grants/compute";
import { jsonError, withErrors } from "@/lib/services/http";

/** GET /api/grants → grant list. GET /api/grants?grant=GRANT_AA_2025&month=2025-09 → full grant bundle. */
export const GET = withErrors((req: NextRequest) => {
  const ds = getDataset();
  const sp = req.nextUrl.searchParams;
  const grantId = sp.get("grant");
  const list = ds.grants.profiles.map((p) => ({ ...p, months: [...new Set(ds.grants.performance.filter((x) => x.grantId === p.grantId).map((x) => x.month))].sort() }));
  if (!grantId) return Response.json({ grants: list });
  const profile = list.find((g) => g.grantId === grantId);
  if (!profile) return jsonError(404, `Unknown grant “${grantId}”`);
  const month = sp.get("month") && profile.months.includes(sp.get("month")!) ? sp.get("month")! : profile.months[profile.months.length - 1];
  const bundle = getGrantBundle(ds.grants, ds.records, grantId, month);
  return Response.json({ grants: list, month, bundle });
});
