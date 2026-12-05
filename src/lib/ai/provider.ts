import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

/**
 * Provider-independent LLM interface. Providers only turn (system, user) into
 * JSON; validation, retries and fallback live in the narrative service.
 */
export interface AIProvider {
  id: "anthropic" | "gemini";
  model: string;
  generateJSON(system: string, user: string, signal?: AbortSignal): Promise<unknown>;
}

export interface AIStatus {
  enabled: boolean;
  provider: "anthropic" | "gemini" | "none";
  model: string | null;
  reason: string;
}

/** Loose wire schema for the model; strict validation happens afterwards in guardrails. */
const WireSchema = z.object({
  sections: z.array(
    z.object({
      key: z.string(),
      heading: z.string(),
      paragraphs: z.array(z.object({ text: z.string(), factIds: z.array(z.string()) })),
    }),
  ),
});

const timeoutMs = () => Number(process.env.AI_TIMEOUT_MS ?? 25000);

class AnthropicProvider implements AIProvider {
  id = "anthropic" as const;
  private client: Anthropic;
  constructor(public model: string) {
    // No SDK-level retries: the narrative service owns the retry and the overall deadline.
    this.client = new Anthropic({ timeout: timeoutMs(), maxRetries: 0 });
  }
  async generateJSON(system: string, user: string, signal?: AbortSignal) {
    const res = await this.client.messages.parse({
      model: this.model,
      max_tokens: 8000,
      system,
      messages: [{ role: "user", content: user }],
      output_config: { effort: "low", format: zodOutputFormat(WireSchema) },
    }, { signal });
    if (res.stop_reason === "refusal") throw new Error("Model declined the request");
    if (res.stop_reason === "max_tokens") throw new Error("Model output was truncated");
    if (!res.parsed_output) throw new Error("Model returned no parseable JSON");
    return res.parsed_output;
  }
}

class GeminiProvider implements AIProvider {
  id = "gemini" as const;
  constructor(public model: string, private key: string) {}
  async generateJSON(system: string, user: string, signal?: AbortSignal) {
    const ctrl = signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs())]) : AbortSignal.timeout(timeoutMs());
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`, {
      method: "POST",
      signal: ctrl,
      headers: { "content-type": "application/json", "x-goog-api-key": this.key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
      }),
    });
    if (!res.ok) throw new Error(`Gemini API error ${res.status}`);
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    return JSON.parse(text);
  }
}

export function getAIStatus(): AIStatus {
  const pref = (process.env.AI_PROVIDER ?? "auto").toLowerCase();
  if (pref === "none" || pref === "off" || pref === "disabled")
    return { enabled: false, provider: "none", model: null, reason: "AI disabled by AI_PROVIDER=none. Deterministic narratives are used." };
  const hasAnthropic = !!process.env.ANTHROPIC_API_KEY;
  const hasGemini = !!process.env.GEMINI_API_KEY;
  if ((pref === "anthropic" || pref === "auto") && hasAnthropic)
    return { enabled: true, provider: "anthropic", model: process.env.ANTHROPIC_MODEL || "claude-opus-5-5", reason: "Anthropic API key configured (server-side)." };
  if ((pref === "gemini" || pref === "auto") && hasGemini)
    return { enabled: true, provider: "gemini", model: process.env.GEMINI_MODEL || "gemini-2.5-flash", reason: "Gemini API key configured (server-side)." };
  return { enabled: false, provider: "none", model: null, reason: "No AI API key configured. Deterministic narratives are used." };
}

/** Returns null (→ deterministic mode) if no provider is configured or it cannot be constructed. */
export function getProvider(): AIProvider | null {
  const s = getAIStatus();
  if (!s.enabled || !s.model) return null;
  try {
    if (s.provider === "anthropic") return new AnthropicProvider(s.model);
    if (s.provider === "gemini") return new GeminiProvider(s.model, process.env.GEMINI_API_KEY!);
  } catch (e) {
    console.error("[ai] provider construction failed:", e instanceof Error ? e.message : e);
  }
  return null;
}
