import "server-only";
import { z } from "zod";
import { unstable_rethrow } from "next/navigation";

export function jsonError(status: number, message: string, details?: unknown) {
  return Response.json({ error: message, details }, { status });
}

export async function parseJsonBody<T extends z.ZodTypeAny>(req: Request, schema: T): Promise<{ ok: true; data: z.infer<T> } | { ok: false; res: Response }> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return { ok: false, res: jsonError(400, "Request body must be valid JSON") };
  }
  const r = schema.safeParse(body);
  if (!r.success) return { ok: false, res: jsonError(400, r.error.issues.map((i) => i.message).join("; ")) };
  return { ok: true, data: r.data };
}

export function withErrors<A extends unknown[]>(fn: (...a: A) => Promise<Response> | Response) {
  return async (...a: A) => {
    try {
      return await fn(...a);
    } catch (e) {
      // Let Next.js internal control-flow errors (e.g. prerender bail-out) propagate.
      unstable_rethrow(e);
      console.error("[api]", e);
      return jsonError(500, "Unexpected server error. The incident was logged.");
    }
  };
}
