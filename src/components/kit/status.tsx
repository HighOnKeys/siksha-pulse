import { AlertOctagon, AlertTriangle, CheckCircle2, CircleDashed, Clock3 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PriorityLevel, RiskStatusOrNoData } from "@/lib/types";
import { SMALL_SAMPLE_SCHOOLS } from "@/lib/config/risk";

const STATUS_STYLE: Record<RiskStatusOrNoData, { cls: string; dot: string; Icon: typeof CheckCircle2 }> = {
  "On Track": { cls: "bg-[#e7f6ea] text-[#0b6b1c] ring-[#b8e3c0]", dot: "var(--status-good)", Icon: CheckCircle2 },
  Behind: { cls: "bg-[#fff6dd] text-[#7a5500] ring-[#f6dc93]", dot: "var(--status-warning)", Icon: Clock3 },
  "At Risk": { cls: "bg-[#fdeee6] text-[#9a3b12] ring-[#f5c6ab]", dot: "var(--status-serious)", Icon: AlertTriangle },
  Critical: { cls: "bg-[#fde8e8] text-[#a11d1e] ring-[#f3b5b5]", dot: "var(--status-critical)", Icon: AlertOctagon },
  "No Data": { cls: "bg-muted text-muted-foreground ring-border", dot: "#9aa5b4", Icon: CircleDashed },
};

export const statusColor = (s: RiskStatusOrNoData) => STATUS_STYLE[s].dot;

/** Risk status always carries icon + label — never color alone. */
export function StatusBadge({ status, className, compact }: { status: RiskStatusOrNoData; className?: string; compact?: boolean }) {
  const { cls, Icon } = STATUS_STYLE[status];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset", cls, className)}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {compact ? null : status}
      {compact ? <span className="sr-only">{status}</span> : null}
    </span>
  );
}

const PRIORITY_STYLE: Record<PriorityLevel, string> = {
  P1: "bg-[#0f1b2d] text-white",
  P2: "bg-[#334155] text-white",
  P3: "bg-[#e2e8f0] text-[#1e293b]",
  P4: "bg-[#f1f5f9] text-[#64748b]",
};
const PRIORITY_LABEL: Record<PriorityLevel, string> = { P1: "Immediate", P2: "High", P3: "Medium", P4: "Monitor" };

export function PriorityBadge({ priority, withLabel }: { priority: PriorityLevel; withLabel?: boolean }) {
  return (
    <span title={`${priority} — ${PRIORITY_LABEL[priority]}`} className={cn("inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold", PRIORITY_STYLE[priority])}>
      {priority}
      {withLabel ? <span className="ml-1 font-sans font-medium">{PRIORITY_LABEL[priority]}</span> : null}
    </span>
  );
}

export function SyntheticBadge({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200", className)}>
      Synthetic data
    </span>
  );
}

export function SmallSampleTag() {
  return (
    <span
      className="rounded bg-amber-50 px-1 py-px text-[10px] font-medium text-amber-800 ring-1 ring-amber-200 ring-inset"
      title={`Small sample: fewer than ${SMALL_SAMPLE_SCHOOLS} schools — rates can swing sharply between months`}
    >
      Small sample
    </span>
  );
}
