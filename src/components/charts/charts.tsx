"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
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

const AXIS = { fontSize: 11, fill: "var(--axis)" };
const GRID = "var(--grid)";
const LEGEND = { fontSize: 12, paddingBottom: 8 } as const;

export const SERIES = {
  participation: { label: "Participation", color: "var(--series-participation)" },
  evidence: { label: "Evidence submission", color: "var(--series-evidence)" },
  attendance: { label: "Attendance", color: "var(--series-attendance)" },
} as const;
type SeriesKey = keyof typeof SERIES;

function TooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="min-w-40 rounded-lg border bg-card px-3 py-2 text-xs shadow-lg">
      <div className="mb-1.5 border-b pb-1.5 font-semibold text-foreground">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2 text-muted-foreground">
          {r.color ? <span className="inline-block size-2 rounded-sm" style={{ background: r.color }} /> : null}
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
  height = 260,
}: {
  data: { label: string; participation: number | null; evidence: number | null; attendance: number | null }[];
  series?: SeriesKey[];
  height?: number;
}) {
  return (
    <div style={{ height }} role="img" aria-label={`Trend of ${series.map((s) => SERIES[s].label).join(", ")} by month`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 48, bottom: 0, left: -8 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} padding={{ left: 24, right: 8 }} />
          <YAxis domain={[0, 1]} tickFormatter={(v) => `${Math.round(v * 100)}%`} tick={AXIS} tickLine={false} axisLine={false} width={44} />
          <ReferenceLine y={0.75} stroke="var(--reference)" strokeDasharray="4 4" label={{ value: "75% target", position: "insideBottomLeft", fontSize: 10.5, fill: "var(--axis)" }} />
          <Tooltip
            cursor={{ stroke: "#94a3b8", strokeWidth: 1 }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <TooltipBox title={String(label)} rows={payload.map((p) => ({ label: SERIES[p.dataKey as SeriesKey].label, value: fmtPct(p.value as number), color: p.color }))} />
              ) : null
            }
          />
          {series.length > 1 ? <Legend verticalAlign="top" align="right" iconType="plainline" wrapperStyle={LEGEND} formatter={(v) => <span className="text-foreground">{SERIES[v as SeriesKey]?.label ?? v}</span>} /> : null}
          {series.map((s) => (
            <Line key={s} dataKey={s} name={s} type="linear" stroke={SERIES[s].color} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: "var(--card)" }} activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }} isAnimationActive={false} connectNulls={false}>
              {/* Direct label on the latest month only — the value readers compare against the target. */}
              <LabelList dataKey={s} content={(props) => endLabel(props, data.length)} />
            </Line>
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function endLabel(props: { x?: unknown; y?: unknown; value?: unknown; index?: number }, n: number) {
  if (props.index !== n - 1 || typeof props.value !== "number") return null;
  return (
    <text x={Number(props.x) + 9} y={Number(props.y)} dy={4} fontSize={11} fontWeight={600} fill="var(--foreground)" className="tabular">
      {fmtPct(props.value)}
    </text>
  );
}

/** Monthly counts as grouped bars (one measure per chart scale). */
export function CountBarChart({
  data,
  bars,
  height = 240,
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
          {bars.length > 1 ? <Legend verticalAlign="top" align="right" iconType="square" iconSize={9} wrapperStyle={LEGEND} formatter={(v) => <span className="text-foreground">{bars.find((b) => b.key === v)?.label}</span>} /> : null}
          {bars.map((b) => (
            <Bar key={b.key} dataKey={b.key} fill={b.color} radius={[4, 4, 0, 0]} maxBarSize={40} isAnimationActive={false} />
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
  const h = height ?? Math.max(220, rows.length * 22 + 52);
  return (
    <div>
      <div style={{ height: h }} role="img" aria-label={`${metricLabel} by geography`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 16, right: 24, bottom: 4, left: 8 }} barCategoryGap={4}>
            <CartesianGrid stroke={GRID} horizontal={false} />
            <XAxis type="number" domain={[0, 1]} tickFormatter={(v) => `${Math.round(v * 100)}%`} tick={AXIS} tickLine={false} axisLine={false} />
            <YAxis type="category" dataKey="name" tick={AXIS} tickLine={false} axisLine={false} width={92} interval={0} />
            <ReferenceLine x={0.75} stroke="var(--reference)" strokeDasharray="4 4" label={{ value: "75%", position: "top", fontSize: 10.5, fill: "var(--axis)" }} />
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
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
      {(["On Track", "Behind", "At Risk", "Critical"] as const).map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: statusColor(s) }} aria-hidden />
          {s}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <span className="h-0 w-4 border-t border-dashed border-[var(--reference)]" aria-hidden />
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
      <div className="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={order.map((k) => `${k}: ${counts[k] ?? 0} ${unit}`).join(", ")}>
        {order.map((k) => (counts[k] ? <div key={k} style={{ width: `${(counts[k] / total) * 100}%`, background: statusColor(k) }} title={`${k}: ${counts[k]} ${unit}`} /> : null))}
      </div>
      <dl className="grid grid-cols-4 gap-2 text-xs">
        {order.map((k) => (
          <div key={k}>
            <dt className="flex items-center gap-1 text-muted-foreground">
              <span className="size-2 rounded-sm" style={{ background: statusColor(k) }} aria-hidden />
              {k}
            </dt>
            <dd className="mt-0.5 text-lg leading-6 font-semibold tabular">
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
    <div style={{ height: 260 }} role="img" aria-label="Cumulative utilization by month against approved budget">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 16, right: 16, bottom: 0, left: 0 }} barGap={2}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} />
          <YAxis domain={[0, Math.ceil((approved * 1.1) / 50) * 50]} tick={AXIS} tickLine={false} axisLine={false} width={44} />
          <ReferenceLine y={approved} stroke="var(--foreground)" strokeDasharray="4 4" label={{ value: `Approved budget ${approved}`, position: "insideTopLeft", fontSize: 10.5, fill: "var(--foreground)" }} />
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
          <Legend verticalAlign="top" align="right" iconType="square" iconSize={9} wrapperStyle={LEGEND} formatter={(v) => <span className="text-foreground">{v === "monthlyUtilized" ? "Utilized this month" : "Cumulative utilized"}</span>} />
          <Bar dataKey="monthlyUtilized" fill="var(--series-attendance)" radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
          <Bar dataKey="cumulativeUtilized" fill="var(--series-participation)" radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
