import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { InfoTip } from "./info-tip";
import { StatusBadge } from "./status";
import { fmtPp, fmtSignedInt, fmtSignedPct, monthLabel } from "@/lib/format";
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

export function KpiCard({
  label,
  value,
  sub,
  definition,
  change,
  previousMonth,
  status,
  testId,
}: {
  label: string;
  value: string;
  sub?: string;
  definition?: React.ReactNode;
  change?: MetricChange | null;
  previousMonth?: string | null;
  status?: RiskStatusOrNoData;
  testId?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-lg border bg-card p-3.5 shadow-[0_1px_0_rgba(15,27,45,0.03)]" data-testid={testId}>
      <div className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
        <span className="truncate">{label}</span>
        {definition ? <InfoTip label={`How ${label} is calculated`}>{definition}</InfoTip> : null}
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold tracking-tight tabular" data-testid={testId ? `${testId}-value` : undefined}>
          {value}
        </span>
        {status ? <StatusBadge status={status} compact /> : null}
      </div>
      {sub ? <div className="truncate text-xs text-muted-foreground tabular">{sub}</div> : null}
      {change !== undefined ? <Delta change={change} previousMonth={previousMonth} /> : null}
    </div>
  );
}
