"use client";

import { useCallback, useEffect, useState } from "react";

export interface ApiState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

async function readError(res: Response) {
  try {
    const j = await res.json();
    return j.error ?? `Request failed (${res.status})`;
  } catch {
    return `Request failed (${res.status})`;
  }
}

/**
 * GET a JSON endpoint; refetches when the URL changes and aborts stale requests.
 * The last good data stays visible while a refetch is in flight (no layout flash);
 * `loading` is derived from whether the latest request has resolved.
 */
export function useApi<T>(url: string | null): ApiState<T> {
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const key = url ? `${nonce}:${url}` : null;
  const [result, setResult] = useState<{ key: string | null; data: T | null; error: string | null }>({ key: null, data: null, error: null });

  useEffect(() => {
    if (!url || !key) return;
    const ctrl = new AbortController();
    fetch(url, { signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(await readError(res));
        return res.json() as Promise<T>;
      })
      .then((d) => setResult({ key, data: d, error: null }))
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setResult((r) => ({ key, data: r.data, error: e instanceof Error ? e.message : "Network error" }));
      });
    return () => ctrl.abort();
  }, [url, key]);

  const loading = !!key && result.key !== key;
  return { data: result.data, error: loading ? null : result.error, loading, reload };
}

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}
