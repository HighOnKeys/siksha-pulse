"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Download, SearchX, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toCsvText } from "@/lib/csv";

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  /** Value used for sorting and CSV export. */
  value?: (row: T) => string | number | null;
  align?: "left" | "right" | "center";
  className?: string;
  sortable?: boolean;
}

function toCsv<T>(rows: T[], cols: Column<T>[]) {
  const exportable = cols.filter((c) => c.value);
  return toCsvText(
    exportable.map((c) => (typeof c.header === "string" ? c.header : c.key)),
    rows.map((r) => exportable.map((c) => c.value!(r))),
  );
}

export function downloadText(filename: string, text: string, type = "text/plain") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Sortable, searchable, paginated table with CSV export. */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  searchText,
  searchPlaceholder = "Search…",
  initialSort,
  pageSize = 15,
  onRowClick,
  exportName,
  empty,
  caption,
  testId,
  rowClassName,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  initialSort?: { key: string; dir: "asc" | "desc" };
  pageSize?: number;
  onRowClick?: (row: T) => void;
  exportName?: string;
  empty?: React.ReactNode;
  caption?: string;
  testId?: string;
  rowClassName?: (row: T) => string | undefined;
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(initialSort ?? null);
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let r = needle && searchText ? rows.filter((x) => searchText(x).toLowerCase().includes(needle)) : rows;
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      if (col?.value) {
        const get = col.value;
        r = [...r].sort((a, b) => {
          const va = get(a),
            vb = get(b);
          if (va === null || va === undefined) return 1;
          if (vb === null || vb === undefined) return -1;
          const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), undefined, { numeric: true });
          return sort.dir === "asc" ? cmp : -cmp;
        });
      }
    }
    return r;
  }, [rows, q, sort, columns, searchText]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const cur = Math.min(page, pages - 1);
  const visible = filtered.slice(cur * pageSize, cur * pageSize + pageSize);

  const toggleSort = (key: string) => {
    setPage(0);
    setSort((s) => (s?.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" }));
  };

  return (
    <div className="space-y-2" data-testid={testId}>
      {(searchText || exportName) && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          {searchText ? (
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(0);
                }}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="h-8 pr-8 pl-8 text-sm"
              />
              {q ? (
                <button type="button" aria-label="Clear search" onClick={() => { setQ(""); setPage(0); }} className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground">
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="tabular" aria-live="polite">
              {q && filtered.length !== rows.length ? `${filtered.length.toLocaleString("en-IN")} of ${rows.length.toLocaleString("en-IN")} rows` : `${filtered.length.toLocaleString("en-IN")} rows`}
            </span>
            {exportName ? (
              <Button variant="outline" size="sm" onClick={() => downloadText(`${exportName}.csv`, toCsv(filtered, columns), "text/csv")}>
                <Download className="size-3.5" /> CSV
              </Button>
            ) : null}
          </div>
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <thead className="border-b bg-[var(--surface-subtle)] text-xs text-muted-foreground">
            <tr>
              {columns.map((c) => {
                const active = sort?.key === c.key;
                const sortable = c.sortable !== false && !!c.value;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={active ? (sort!.dir === "asc" ? "ascending" : "descending") : undefined}
                    className={cn("h-9 px-3 font-medium whitespace-nowrap", c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : "text-left", c.className)}
                  >
                    {sortable ? (
                      <button type="button" onClick={() => toggleSort(c.key)} className={cn("inline-flex items-center gap-1 uppercase hover:text-foreground", active && "text-foreground", c.align === "right" && "flex-row-reverse")}>
                        {c.header}
                        {active ? sort!.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-40" />}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-3 py-10 text-center text-sm text-muted-foreground">
                  <SearchX className="mx-auto mb-2 size-5 opacity-60" aria-hidden />
                  {q ? <>No rows match “{q}”.</> : (empty ?? "No rows in this scope.")}
                </td>
              </tr>
            ) : (
              visible.map((r) => (
                <tr
                  key={rowKey(r)}
                  onClick={onRowClick ? () => onRowClick(r) : undefined}
                  onKeyDown={onRowClick ? (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onRowClick(r)) : undefined}
                  tabIndex={onRowClick ? 0 : undefined}
                  className={cn("border-t align-top first:border-t-0", onRowClick && "cursor-pointer hover:bg-accent/50 focus-visible:bg-accent/60 focus-visible:outline-none", rowClassName?.(r))}
                >
                  {columns.map((c) => (
                    <td key={c.key} className={cn("px-3 py-2.5", c.align === "right" ? "text-right tabular" : c.align === "center" ? "text-center" : "", c.className)}>
                      {c.cell(r)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {pages > 1 ? (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="tabular">
            Showing {(cur * pageSize + 1).toLocaleString("en-IN")}–{Math.min(filtered.length, (cur + 1) * pageSize).toLocaleString("en-IN")} of {filtered.length.toLocaleString("en-IN")}
          </span>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="icon-sm" aria-label="First page" disabled={cur === 0} onClick={() => setPage(0)}>
              <ChevronsLeft className="size-4" />
            </Button>
            <Button variant="outline" size="icon-sm" aria-label="Previous page" disabled={cur === 0} onClick={() => setPage(cur - 1)}>
              <ChevronLeft className="size-4" />
            </Button>
            <span className="px-1 tabular">
              Page {cur + 1} of {pages}
            </span>
            <Button variant="outline" size="icon-sm" aria-label="Next page" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>
              <ChevronRight className="size-4" />
            </Button>
            <Button variant="outline" size="icon-sm" aria-label="Last page" disabled={cur >= pages - 1} onClick={() => setPage(pages - 1)}>
              <ChevronsRight className="size-4" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
