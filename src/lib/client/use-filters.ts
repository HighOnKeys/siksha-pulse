"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo } from "react";

export const FILTER_KEYS = ["month", "district", "block", "grade", "subject"] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];
export type FilterState = Partial<Record<FilterKey, string>>;

/**
 * Filters live in the URL so views are shareable and the back button works.
 * Changing a parent filter clears dependent ones (district → block).
 */
/**
 * The last URL we asked the router for. router.replace() commits asynchronously, so two
 * quick filter changes (grade, then subject) must build on the pending URL, not on the
 * stale useSearchParams() snapshot — otherwise the second change silently drops the first.
 */
let pending: { path: string; qs: string } | null = null;

function baseParams(pathname: string, sp: URLSearchParams | { toString(): string }) {
  const current = sp.toString();
  if (pending && pending.path === pathname && pending.qs !== current) return new URLSearchParams(pending.qs);
  pending = null;
  return new URLSearchParams(current);
}

function replaceUrl(router: { replace: (href: string, o?: { scroll?: boolean }) => void }, pathname: string, next: URLSearchParams) {
  const qs = next.toString();
  pending = { path: pathname, qs };
  router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
}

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
      const next = baseParams(pathname, sp);
      for (const [k, v] of Object.entries(patch)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      if ("district" in patch && !("block" in patch) && !opts.keepOthers) next.delete("block");
      replaceUrl(router, pathname, next);
    },
    [sp, router, pathname],
  );

  const reset = useCallback(
    (keep: string[] = ["month"]) => {
      const base = baseParams(pathname, sp);
      const next = new URLSearchParams();
      for (const k of keep) {
        const v = base.get(k);
        if (v) next.set(k, v);
      }
      replaceUrl(router, pathname, next);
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

/**
 * Keep the URL equal to the server-normalised filters once the response for the
 * CURRENT URL has arrived (pass undefined while loading). Drops invalid values and
 * fills an implied district (e.g. a shared link with only ?block=), so the filter
 * bar always shows — and can clear — exactly what the data is scoped to.
 */
export function useCanonicalFilters(normalized: object | undefined, keys: readonly string[] = FILTER_KEYS) {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (!normalized) return;
    // Never canonicalise against a URL change that is still in flight.
    if (pending && pending.path === pathname && pending.qs !== sp.toString()) return;
    const next = new URLSearchParams(sp.toString());
    let changed = false;
    for (const k of keys) {
      const cur = sp.get(k);
      const v = (normalized as Record<string, unknown>)[k];
      const want = v === undefined || v === null ? null : String(v);
      if (k === "month" && cur === null) continue; // default month stays implicit
      if (cur !== want) {
        changed = true;
        if (want === null) next.delete(k);
        else next.set(k, want);
      }
    }
    if (changed) replaceUrl(router, pathname, next);
  }, [normalized, keys, sp, router, pathname]);
}
