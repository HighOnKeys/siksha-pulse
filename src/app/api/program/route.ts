import type { NextRequest } from "next/server";
import { getDataset } from "@/lib/data/store";
import { getProgramView, normalizeFilters } from "@/lib/services/program";
import { withErrors } from "@/lib/services/http";

/** GET /api/program?month=2025-09&district=&block=&grade=6|7|8&subject=science|math */
export const GET = withErrors((req: NextRequest) => {
  const ds = getDataset();
  const sp = req.nextUrl.searchParams;
  const filters = normalizeFilters(ds, {
    month: sp.get("month") ?? undefined,
    district: sp.get("district") ?? undefined,
    block: sp.get("block") ?? undefined,
    grade: sp.get("grade") ?? undefined,
    subject: sp.get("subject") ?? undefined,
  });
  return Response.json(getProgramView(ds, filters));
});
