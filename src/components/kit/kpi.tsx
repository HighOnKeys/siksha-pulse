import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { InfoTip } from "./info-tip";
import { StatusBadge } from "./status";
import { fmtPp, fmtSignedInt, fmtSignedPct, monthLabel } from "@/lib/format";
import { RISK_THRESHOLDS } from "@/lib/config/risk";
import { statusColor } from "./status";
import type { MetricChange, RiskStatusOrNoData } from "@/lib/types";

export function Delta({ change, previousMonth }: { change: MetricChange | null | undefined; previousMonth?: string | null }) {
  if (!change || change.absoluteChange === null) return <span className="text-xs text-muted-foreground">No prior month</span>;
  const v = change.absoluteChange;
  const Icon = v > 0.0001 ? ArrowUpRight : v < -0.0001 ? ArrowDownRight : ArrowRight;
  const tone = v > 0.0001 ? "text-[#0b6b1c]" : v < -0.0001 ? "text-[#a11d1e]" : "text-muted-foreground";
  const main = change.kind === "rate" ? fmtPp(v, 1, true) : fmtSignedInt(v);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 text-xs">
      <span className={cn("inline-flex items-center gap-0.5 font-medium tabular", tone)}>
        <Icon className="size-3.5" aria-hidden />
        {main}
      </span>
      <span className="text-muted-foreground tabular">
        ({fmtSignedPct(change.relativeChange)} rel.){previousMonth ? ` vs ${monthLabel(previousMonth, true)}` : ""}
      </span>
    </span>
  );
}

/** Value against the target, with the risk band boundaries marked. The fill uses the status color; the label carries the status. */
export function TargetMeter({ value, status }: { value: number | null; status?: RiskStatusOrNoData }) {
  if (value === null) return null;
  const pct = Math.max(0, Math.min(1, value)) * 100;
  const target = RISK_THRESHOLDS.onTrack * 100;
  return (
    <div className="mt-1" aria-hidden>
      <div className="relative h-1.5 w-full rounded-full bg-muted">
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${pct}%`, background: status ? statusColor(status) : "var(--primary)" }} />
        {[RISK_THRESHOLDS.atRisk, RISK_THRESHOLDS.behind].map((t) => (
          <span key={t} className="absolute -top-px h-2 w-px bg-background" style={{ left: `${t * 100}%` }} />
        ))}
        <span className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-foreground/70" style={{ left: `calc(${target}% - 1px)` }} />
      </div>
      <div className="relative mt-1 h-3 text-[10px] text-muted-foreground">
        <span className="absolute -translate-x-1/2 tabular" style={{ left: `${target}%` }}>{target}% target</span>
      </div>
    </div>
  );
}

export function KpiCard({
  label,
  value,
  sub,
  definition,
  change,
  previousMonth,
  status,
  testId,
  meter,
  emphasis,
}: {
  label: string;
  value: string;
  sub?: string;
  definition?: React.ReactNode;
  change?: MetricChange | null;
  previousMonth?: string | null;
  status?: RiskStatusOrNoData;
  testId?: string;
  /** Rate (0–1) to draw against the 75% target. */
  meter?: number | null;
  /** Headline indicator: larger figure. */
  emphasis?: boolean;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5 rounded-xl border bg-card shadow-[0_1px_2px_rgba(15,27,45,0.04)]", emphasis ? "p-4" : "p-3.5")} data-testid={testId}>
      <div className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
        <span className="truncate">{label}</span>
        {definition ? <InfoTip label={`How ${label} is calculated`}>{definition}</InfoTip> : null}
        {status && emphasis ? <span className="ml-auto"><StatusBadge status={status} /></span> : null}
      </div>
      <div className="flex items-baseline gap-2">
        <span className={cn("font-semibold tracking-tight tabular", emphasis ? "text-[30px] leading-9" : "text-2xl")} data-testid={testId ? `${testId}-value` : undefined}>
          {value}
        </span>
        {status && !emphasis ? <StatusBadge status={status} compact /> : null}
      </div>
      {meter !== undefined ? <TargetMeter value={meter} status={status} /> : null}
      {sub ? <div className="line-clamp-2 text-xs text-muted-foreground tabular">{sub}</div> : null}
      {change !== undefined ? <Delta change={change} previousMonth={previousMonth} /> : null}
    </div>
  );
}
