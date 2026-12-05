"use client";

import type { Column } from "@/components/kit/data-table";
import { InfoTip } from "@/components/kit/info-tip";
import { PriorityBadge, SmallSampleTag, StatusBadge } from "@/components/kit/status";
import { PpChange } from "./shared";
import { fmtPct } from "@/lib/format";
import type { GeoRow } from "@/lib/services/program";

export function geoColumns(level: "district" | "block", opts: { showDistrict?: boolean } = {}): Column<GeoRow>[] {
  const cols: Column<GeoRow>[] = [
    { key: "rank", header: "#", cell: (r) => <span className="text-xs text-muted-foreground tabular">{r.rank}</span>, value: (r) => r.rank, align: "right" },
    {
      key: "name",
      header: level === "district" ? "District" : "Block",
      cell: (r) => (
        <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
          <span className="font-medium">{level === "block" ? r.shortName : r.name}</span>
          {r.smallSample ? <SmallSampleTag /> : null}
        </div>
      ),
      value: (r) => r.name,
    },
  ];
  if (opts.showDistrict) cols.push({ key: "district", header: "District", cell: (r) => <span className="whitespace-nowrap">{r.district}</span>, value: (r) => r.district });
  cols.push(
    { key: "schools", header: "Schools", cell: (r) => r.schools, value: (r) => r.schools, align: "right" },
    ...(level === "district" ? [{ key: "blocks", header: "Blocks", cell: (r: GeoRow) => r.blockCount ?? "—", value: (r: GeoRow) => r.blockCount ?? null, align: "right" as const }] : []),
    { key: "participation", header: "Participation", cell: (r) => fmtPct(r.participation), value: (r) => r.participation, align: "right" },
    { key: "pChange", header: "Δ pp", className: "text-xs", cell: (r) => <PpChange v={r.participationChangePp} />, value: (r) => r.participationChangePp, align: "right" },
    { key: "evidence", header: "Evidence", cell: (r) => fmtPct(r.evidence), value: (r) => r.evidence, align: "right" },
    { key: "eChange", header: "Δ pp", className: "text-xs", cell: (r) => <PpChange v={r.evidenceChangePp} />, value: (r) => r.evidenceChangePp, align: "right" },
    { key: "attendance", header: "Attendance", cell: (r) => fmtPct(r.attendance), value: (r) => r.attendance, align: "right" },
    { key: "aChange", header: "Δ pp", className: "text-xs", cell: (r) => <PpChange v={r.attendanceChangePp} />, value: (r) => r.attendanceChangePp, align: "right" },
    {
      key: "status",
      header: "Status",
      cell: (r) => (
        <span className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <StatusBadge status={r.status} />
          {r.outlierSchools ? <span className="text-xs text-amber-700" title={`${r.outlierSchools} school(s) with a class-enrollment outlier — see Data & Methodology`} aria-label="Enrollment outlier flag">⚑</span> : null}
          <InfoTip label={`Why ${r.name} is ${r.status}`}>
            <span className="block font-medium">{r.explanation}</span>
            {r.outlierSchools ? <span className="mt-1 block text-amber-200">Includes {r.outlierSchools} school(s) with a class-enrollment outlier; the classification may be driven by it.</span> : null}
            {r.followUps.length ? <span className="mt-1 block">Follow-up: {r.followUps[0]}</span> : null}
          </InfoTip>
        </span>
      ),
      value: (r) => ["On Track", "Behind", "At Risk", "Critical", "No Data"].indexOf(r.status),
    },
    { key: "priority", header: "Priority", cell: (r) => <PriorityBadge priority={r.priority} />, value: (r) => Number(r.priority.slice(1)) * 1000 - r.gapScore, align: "center" },
  );
  return cols;
}
