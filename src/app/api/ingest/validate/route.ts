import { ingestPblFiles } from "@/lib/data/ingest";
import { jsonError, withErrors } from "@/lib/services/http";

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * POST /api/ingest/validate (multipart form, field "file")
 * Dry-run validation of a monthly PBL CSV. Nothing is persisted; use
 * `npm run seed` to import files placed in data/raw/pbl.
 */
export const POST = withErrors(async (req: Request) => {
  // Reject oversized or non-multipart bodies BEFORE buffering them into memory.
  const len = Number(req.headers.get("content-length") ?? NaN);
  if (!Number.isFinite(len)) return jsonError(411, "Content-Length header is required.");
  if (len > MAX_BYTES + 64 * 1024) return jsonError(413, "File is larger than 5 MB.");
  if (!(req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) return jsonError(415, "Upload a CSV file as multipart/form-data (field “file”).");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError(400, "Upload a CSV file as multipart/form-data (field “file”).");
  }
  const file = form.get("file");
  if (!(file instanceof File)) return jsonError(400, "No file uploaded.");
  if (file.size > MAX_BYTES) return jsonError(413, "File is larger than 5 MB.");
  if (!/\.csv$/i.test(file.name)) return jsonError(400, "Only .csv files are accepted.");
  const text = await file.text();
  const { report } = ingestPblFiles([{ name: file.name, text }]);
  return Response.json({ report });
});
