/** Consistent number formatting used by UI, reports and narrative validation. */

export function fmtPct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

export function fmtInt(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return Math.round(value).toLocaleString("en-IN");
}

/** Percentage points, value already in pp units. */
export function fmtPp(value: number | null | undefined, digits = 1, signed = false): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const s = value.toFixed(digits);
  return `${signed && value > 0 ? "+" : ""}${s} pp`;
}

export function fmtSignedPct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(digits)}%`;
}

export function fmtSignedInt(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${value > 0 ? "+" : ""}${fmtInt(value)}`;
}

export function fmtUnits(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return `${fmtInt(value)} units`;
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function monthLabel(month: string, short = false): string {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  const name = MONTH_NAMES[m - 1];
  return short ? `${name.slice(0, 3)} ${y}` : `${name} ${y}`;
}

export function safeDiv(n: number, d: number): number | null {
  return d > 0 ? n / d : null;
}

export function shortBlock(block: string): string {
  const i = block.lastIndexOf(" - ");
  return i >= 0 ? block.slice(i + 3) : block;
}
