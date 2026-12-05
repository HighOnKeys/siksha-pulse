import { connection } from "next/server";
import { getAIStatus } from "@/lib/ai/provider";

/** GET /api/ai/status — read per request (not frozen at build time); never exposes keys or calls the provider. */
export async function GET() {
  await connection();
  return Response.json(getAIStatus());
}
