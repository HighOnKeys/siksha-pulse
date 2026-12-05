"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fmtInt, fmtPct } from "@/lib/format";
import { statusColor } from "@/components/kit/status";
import type { RiskStatusOrNoData } from "@/lib/types";

const AXIS = { fontSize: 11, fill: "#5b6779" };
const GRID = "#e8ecf1";

export const SERIES = {
  participation: { label: "Participation", color: "var(--series-participation)" },
  evidence: { label: "Evidence submission", color: "var(--series-evidence)" },
  attendance: { label: "Attendance", color: "var(--series-attendance)" },
} as const;
type SeriesKey = keyof typeof SERIES;

function TooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-md border bg-card px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-medium text-foreground">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2 text-muted-foreground">
          {r.color ? <span className="inline-block h-0.5 w-3 rounded" style={{ background: r.color }} /> : null}
          <span>{r.label}</span>
          <span className="ml-auto pl-3 font-medium text-foreground tabular">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Rate trend across months with the 75% target line. */
export function RateTrendChart({
  data,
  series = ["participation", "evidence", "attendance"],
  height = 240,
}: {
  data: { label: string; participation: number | null; evidence: number | null; attendance: number | null }[];
  series?: SeriesKey[];
  height?: number;
}) {
  return (
    <div style={{ height }} role="img" aria-label={`Trend of ${series.map((s) => SERIES[s].label).join(", ")} by month`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: -8 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} />
          <YAxis domain={[0, 1]} tickFormatter={(v) => `${Math.round(v * 100)}%`} tick={AXIS} tickLine={false} axisLine={false} width={44} />
          <ReferenceLine y={0.75} stroke="#94a3b8" strokeDasharray="4 4" label={{ value: "75% target", position: "insideTopRight", fontSize: 10, fill: "#5b6779" }} />
          <Tooltip
            cursor={{ stroke: "#94a3b8", strokeWidth: 1 }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <TooltipBox title={String(label)} rows={payload.map((p) => ({ label: SERIES[p.dataKey as SeriesKey].label, value: fmtPct(p.value as number), color: p.color }))} />
              ) : null
            }
          />
          {series.length > 1 ? <Legend iconType="plainline" wrapperStyle={{ fontSize: 11, color: "#0f1b2d" }} formatter={(v) => <span className="text-foreground">{SERIES[v as SeriesKey]?.label ?? v}</span>} /> : null}
          {series.map((s) => (
            <Line key={s} dataKey={s} name={s} type="linear" stroke={SERIES[s].color} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: "#fff" }} activeDot={{ r: 5 }} isAnimationActive={false} connectNulls={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Monthly counts as grouped bars (one measure per chart scale). */
export function CountBarChart({
  data,
  bars,
  height = 220,
  ariaLabel,
}: {
  data: Record<string, string | number | null>[];
  bars: { key: string; label: string; color: string }[];
  height?: number;
  ariaLabel: string;
}) {
  return (
    <div style={{ height }} role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(v) => fmtInt(v)} width={56} />
          <Tooltip
            cursor={{ fill: "rgba(15,27,45,0.04)" }}
            content={({ active, payload, label }) =>
              active && payload?.length ? <TooltipBox title={String(label)} rows={payload.map((p) => ({ label: bars.find((b) => b.key === p.dataKey)!.label, value: fmtInt(p.value as number), color: p.color }))} /> : null
            }
          />
          {bars.length > 1 ? <Legend wrapperStyle={{ fontSize: 11 }} formatter={(v) => <span className="text-foreground">{bars.find((b) => b.key === v)?.label}</span>} /> : null}
          {bars.map((b) => (
            <Bar key={b.key} dataKey={b.key} fill={b.color} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Horizontal bars per geography, colored by risk status of the plotted indicator (status shown in tooltip + legend). */
export function GeoBarChart({
  rows,
  metricLabel,
  height,
  onSelect,
}: {
  rows: { name: string; value: number | null; status: RiskStatusOrNoData; schools: number }[];
  metricLabel: string;
  height?: number;
  onSelect?: (name: string) => void;
}) {
  const h = height ?? Math.max(220, rows.length * 22 + 40);
  return (
    <div>
      <div style={{ height: h }} role="img" aria-label={`${metricLabel} by geography`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 8 }} barCategoryGap={4}>
            <CartesianGrid stroke={GRID} horizontal={false} />
            <XAxis type="number" domain={[0, 1]} tickFormatter={(v) => `${Math.round(v * 100)}%`} tick={AXIS} tickLine={false} axisLine={false} />
            <YAxis type="category" dataKey="name" tick={AXIS} tickLine={false} axisLine={false} width={86} interval={0} />
            <ReferenceLine x={0.75} stroke="#64748b" strokeDasharray="4 4" />
            <Tooltip
              cursor={{ fill: "rgba(15,27,45,0.05)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0].payload as (typeof rows)[number];
                return <TooltipBox title={r.name} rows={[{ label: metricLabel, value: fmtPct(r.value) }, { label: "Status", value: r.status }, { label: "Schools", value: fmtInt(r.schools) }]} />;
              }}
            />
            <Bar dataKey="value" radius={[0, 4, 4, 0]} isAnimationActive={false} onClick={(d) => onSelect?.((d as unknown as { name: string }).name)} style={{ cursor: onSelect ? "pointer" : "default" }}>
              {rows.map((r) => (
                <Cell key={r.name} fill={statusColor(r.status)} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <StatusLegend />
    </div>
  );
}

export function StatusLegend() {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
      {(["On Track", "Behind", "At Risk", "Critical"] as const).map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: statusColor(s) }} aria-hidden />
          {s}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <span className="h-0 w-4 border-t border-dashed border-slate-500" aria-hidden />
        75% target
      </span>
    </div>
  );
}

/** Distribution of geographies across risk statuses as a single segmented bar with counts. */
export function StatusDistribution({ counts, unit }: { counts: Record<string, number>; unit: string }) {
  const order = ["On Track", "Behind", "At Risk", "Critical"] as const;
  const total = order.reduce((s, k) => s + (counts[k] ?? 0), 0);
  if (!total) return <p className="text-sm text-muted-foreground">No data.</p>;
  return (
    <div className="space-y-2">
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded" role="img" aria-label={order.map((k) => `${k}: ${counts[k] ?? 0} ${unit}`).join(", ")}>
        {order.map((k) => (counts[k] ? <div key={k} style={{ width: `${(counts[k] / total) * 100}%`, background: statusColor(k) }} title={`${k}: ${counts[k]} ${unit}`} /> : null))}
      </div>
      <dl className="grid grid-cols-4 gap-2 text-xs">
        {order.map((k) => (
          <div key={k}>
            <dt className="flex items-center gap-1 text-muted-foreground">
              <span className="size-2 rounded-sm" style={{ background: statusColor(k) }} aria-hidden />
              {k}
            </dt>
            <dd className="text-base font-semibold tabular">
              {counts[k] ?? 0}
              <span className="ml-1 text-[11px] font-normal text-muted-foreground">{total ? `${Math.round(((counts[k] ?? 0) / total) * 100)}%` : ""}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Grant finance: cumulative utilization per month against the approved budget. */
export function FinanceChart({ data, approved }: { data: { label: string; monthlyUtilized: number; cumulativeUtilized: number }[]; approved: number }) {
  return (
    <div style={{ height: 220 }} role="img" aria-label="Cumulative utilization by month against approved budget">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 16, right: 16, bottom: 0, left: 0 }} barGap={2}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} />
          <YAxis domain={[0, Math.ceil((approved * 1.1) / 50) * 50]} tick={AXIS} tickLine={false} axisLine={false} width={44} />
          <ReferenceLine y={approved} stroke="#0f1b2d" strokeDasharray="4 4" label={{ value: `Approved ${approved}`, position: "insideTopRight", fontSize: 10, fill: "#0f1b2d" }} />
          <Tooltip
            cursor={{ fill: "rgba(15,27,45,0.04)" }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <TooltipBox
                  title={String(label)}
                  rows={[
                    { label: "Utilized this month", value: `${fmtInt(payload[0].payload.monthlyUtilized)} units`, color: "var(--series-attendance)" },
                    { label: "Cumulative utilized", value: `${fmtInt(payload[0].payload.cumulativeUtilized)} units`, color: "var(--series-participation)" },
                    { label: "Of approved", value: fmtPct(payload[0].payload.cumulativeUtilized / approved) },
                  ]}
                />
              ) : null
            }
          />
          <Legend wrapperStyle={{ fontSize: 11 }} formatter={(v) => <span className="text-foreground">{v === "monthlyUtilized" ? "Utilized this month" : "Cumulative utilized"}</span>} />
          <Bar dataKey="monthlyUtilized" fill="var(--series-attendance)" radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
          <Bar dataKey="cumulativeUtilized" fill="var(--series-participation)" radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
