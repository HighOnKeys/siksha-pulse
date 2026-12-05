"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";

export const FILTER_KEYS = ["month", "district", "block", "grade", "subject"] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];
export type FilterState = Partial<Record<FilterKey, string>>;

/**
 * Filters live in the URL so views are shareable and the back button works.
 * Changing a parent filter clears dependent ones (district → block).
 */
export function useFilters(keys: readonly string[] = FILTER_KEYS) {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const filters = useMemo(() => {
    const f: Record<string, string> = {};
    for (const k of keys) {
      const v = sp.get(k);
      if (v) f[k] = v;
    }
    return f as FilterState & Record<string, string>;
  }, [sp, keys]);

  const setFilters = useCallback(
    (patch: Record<string, string | undefined>, opts: { keepOthers?: boolean } = {}) => {
      const next = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      if ("district" in patch && !("block" in patch) && !opts.keepOthers) next.delete("block");
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [sp, router, pathname],
  );

  const reset = useCallback(
    (keep: string[] = ["month"]) => {
      const next = new URLSearchParams();
      for (const k of keep) {
        const v = sp.get(k);
        if (v) next.set(k, v);
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [sp, router, pathname],
  );

  const query = useMemo(() => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) q.set(k, v);
    return q.toString();
  }, [filters]);

  return { filters, setFilters, reset, query, searchParams: sp };
}
