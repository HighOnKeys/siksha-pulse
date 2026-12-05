"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "./native-select";
import { useFilters } from "@/lib/client/use-filters";
import { monthLabel, shortBlock } from "@/lib/format";

export function FilterBar({
  months,
  districts,
  blocks,
  show = ["month", "district", "block", "grade", "subject"],
  activeMonth,
}: {
  months: string[];
  districts: string[];
  blocks: string[];
  show?: ("month" | "district" | "block" | "grade" | "subject")[];
  activeMonth: string;
}) {
  const { filters, setFilters, reset } = useFilters();
  const has = (k: string) => show.includes(k as never);
  const active = ["district", "block", "grade", "subject"].filter((k) => has(k) && filters[k as keyof typeof filters]).length;

  return (
    <div className="no-print z-20 -mx-4 mb-5 border-y bg-background/95 px-4 py-3 backdrop-blur md:sticky md:top-14 md:-mx-6 md:border-t-0 md:px-6" role="search" aria-label="Program filters">
      <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-3 lg:flex lg:flex-wrap">
        {has("month") && (
          <NativeSelect className="lg:w-40" label="Reporting month" testId="filter-month" value={filters.month ?? activeMonth} onChange={(v) => setFilters({ month: v }, { keepOthers: true })} options={months.map((m) => ({ value: m, label: monthLabel(m) }))} />
        )}
        {has("district") && (
          <NativeSelect className="lg:w-44" label="District" testId="filter-district" value={filters.district ?? ""} placeholder="All districts" onChange={(v) => setFilters({ district: v || undefined })} options={districts.map((d) => ({ value: d, label: d }))} />
        )}
        {has("block") && (
          <NativeSelect
            className="lg:w-44"
            label="Block"
            testId="filter-block"
            value={filters.block ?? ""}
            placeholder={filters.district ? "All blocks" : "Select a district first"}
            disabled={!filters.district}
            onChange={(v) => setFilters({ block: v || undefined }, { keepOthers: true })}
            options={blocks.map((b) => ({ value: b, label: shortBlock(b) }))}
          />
        )}
        {has("grade") && (
          <NativeSelect className="lg:w-32" label="Grade" testId="filter-grade" value={filters.grade ?? ""} placeholder="Classes 6–8" onChange={(v) => setFilters({ grade: v || undefined }, { keepOthers: true })} options={[6, 7, 8].map((g) => ({ value: String(g), label: `Class ${g}` }))} />
        )}
        {has("subject") && (
          <NativeSelect className="lg:w-36" label="Subject" testId="filter-subject" value={filters.subject ?? ""} placeholder="Science & Math" onChange={(v) => setFilters({ subject: v || undefined }, { keepOthers: true })} options={[{ value: "science", label: "Science" }, { value: "math", label: "Math" }]} />
        )}
        <Button variant="ghost" size="sm" className="h-8 justify-self-start" disabled={active === 0} onClick={() => reset(["month"])} data-testid="filter-reset">
          <RotateCcw className="size-3.5" /> Reset{active ? ` (${active})` : ""}
        </Button>
      </div>
    </div>
  );
}
