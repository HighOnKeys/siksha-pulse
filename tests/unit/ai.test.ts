import { describe, expect, it, vi } from "vitest";
import { buildGrantSpec, buildReviewSpec } from "@/lib/ai/facts";
import { validateNarrative } from "@/lib/ai/guardrails";
import { generateNarrative } from "@/lib/ai/narrative";
import type { AIProvider } from "@/lib/ai/provider";
import { getGrantBundle } from "@/lib/grants/compute";
import { buildReviewSummary } from "@/lib/services/program";
import { loadDataset } from "./helpers";

const ds = loadDataset();
const grantSpec = (id: string, m: string) => buildGrantSpec(getGrantBundle(ds.grants, ds.records, id, m)!, ds.records, ds.months, m);
const ctxOf = (spec: ReturnType<typeof grantSpec>) => ({ facts: spec.facts, requiredSectionKeys: spec.sectionPlan.map((s) => s.key), allowedEntities: spec.allowedEntities });

function mockProvider(...responses: (unknown | Error)[]): AIProvider & { calls: number } {
  const p = {
    id: "anthropic" as const,
    model: "mock-model",
    calls: 0,
    generateJSON: vi.fn(async () => {
      const r = responses[Math.min(p.calls++, responses.length - 1)];
      if (r instanceof Error) throw r;
      return r;
    }),
  };
  return p;
}

describe("fact payloads", () => {
  it("grant facts contain computed finance and performance values with calculations", () => {
    const spec = grantSpec("GRANT_AA_2025", "2025-09");
    const byId = Object.fromEntries(spec.facts.map((f) => [f.id, f]));
    expect(byId.F1.value).toBe(425);
    expect(byId.F3.value).toBe(341);
    expect(byId.F4.display).toBe("80.2%");
    expect(byId.R2.value).toBe(618);
    expect(byId.R8.calculation).toContain("2 ×");
    expect(byId["E-NEWS_AA_01"].display).toContain("Synthetic news clipping");
    expect(spec.sectionPlan.map((s) => s.key)).toEqual(["overview", "period", "finance", "outcomes", "evidence_submission", "attendance", "milestones", "risks", "evidence_refs", "next_steps"]);
  });

  it("states missing evidence explicitly instead of inventing it", () => {
    const spec = grantSpec("GRANT_BB_2025", "2025-07");
    const ev = spec.deterministic.find((s) => s.key === "evidence_refs")!;
    expect(ev.paragraphs[0].text).toMatch(/No evidence or media assets are indexed/);
  });
});

describe("deterministic narratives pass their own guardrails", () => {
  for (const id of ["GRANT_AA_2025", "GRANT_BB_2025", "GRANT_CC_2025"])
    for (const m of ["2025-07", "2025-08", "2025-09"])
      it(`${id} ${m}`, () => {
        const spec = grantSpec(id, m);
        const v = validateNarrative({ sections: spec.deterministic }, ctxOf(spec));
        expect(v.issues).toEqual([]);
      });

  it("review summary (program and district scope)", () => {
    for (const f of [{ month: "2025-09" }, { month: "2025-08", district: "District J" }, { month: "2025-07" }]) {
      const spec = buildReviewSpec(buildReviewSummary(ds, f));
      const v = validateNarrative({ sections: spec.deterministic }, ctxOf(spec));
      expect(v.issues).toEqual([]);
    }
  });
});

describe("guardrail rejections", () => {
  const spec = grantSpec("GRANT_AA_2025", "2025-09");
  const ctx = ctxOf(spec);
  const withText = (key: string, text: string, factIds = ["R3"]) => ({
    sections: spec.deterministic.map((s) => (s.key === key ? { ...s, paragraphs: [{ text, factIds }] } : s)),
  });

  it("rejects invalid JSON shapes", () => {
    expect(validateNarrative("not json", ctx).ok).toBe(false);
    expect(validateNarrative({ sections: [{ key: "x" }] }, ctx).ok).toBe(false);
  });
  it("rejects missing and extra sections", () => {
    const v = validateNarrative({ sections: spec.deterministic.slice(1) }, ctx);
    expect(v.issues.some((i) => /Missing required section “overview”/.test(i))).toBe(true);
    const extra = validateNarrative({ sections: [...spec.deterministic, { key: "bonus", heading: "x", paragraphs: [{ text: "ok", factIds: [] }] }] }, ctx);
    expect(extra.issues.some((i) => /Unexpected section/.test(i))).toBe(true);
  });
  it("rejects invented numbers", () => {
    const v = validateNarrative(withText("outcomes", "PBL completion reached 97.3% this month."), ctx);
    expect(v.ok).toBe(false);
    expect(v.issues.join()).toMatch(/97.3/);
  });
  it("accepts numbers that appear in facts", () => {
    expect(validateNarrative(withText("outcomes", "PBL completion reached 93.5%, with 618 schools completing PBL.", ["R3", "R2"]), ctx).ok).toBe(true);
  });
  it("rejects unknown fact ids", () => {
    expect(validateNarrative(withText("outcomes", "Completion improved.", ["ZZ9"]), ctx).issues.join()).toMatch(/unknown fact id/);
  });
  it("rejects invented districts and donors", () => {
    expect(validateNarrative(withText("overview", "The grant also covers District Q.", ["P3"]), ctx).ok).toBe(false);
    expect(validateNarrative(withText("overview", "Co-funded by Donor ZZ.", ["P1"]), ctx).ok).toBe(false);
  });
  it("rejects causal claims", () => {
    expect(validateNarrative(withText("outcomes", "Completion rose due to facilitator orientation.", ["R3"]), ctx).ok).toBe(false);
    expect(validateNarrative(withText("outcomes", "Orientation led to higher completion.", ["R3"]), ctx).ok).toBe(false);
  });
  it("rejects presenting synthetic media as real validation", () => {
    expect(validateNarrative(withText("evidence_refs", "Real news coverage confirms the progress.", ["E-NEWS_AA_01"]), ctx).ok).toBe(false);
  });
  it("rejects figures with no citation", () => {
    expect(validateNarrative(withText("outcomes", "Completion was 93.5%.", []), ctx).issues.join()).toMatch(/must cite at least one fact/);
  });
});

describe("generateNarrative orchestration", () => {
  const spec = grantSpec("GRANT_CC_2025", "2025-09");
  const valid = { sections: spec.deterministic };
  const invalid = { sections: [{ key: "overview", heading: "x", paragraphs: [{ text: "Completion hit 99.9%.", factIds: ["R3"] }] }] };

  it("uses deterministic generation when no provider is configured", async () => {
    const r = await generateNarrative(spec, null);
    expect(r.meta.mode).toBe("deterministic");
    expect(r.meta.fallbackReason).toBe("AI not configured");
    expect(r.meta.validation.passed).toBe(true);
    expect(r.sections).toEqual(spec.deterministic);
  });

  it("accepts a valid LLM response", async () => {
    const p = mockProvider(valid);
    const r = await generateNarrative(spec, p, { useAI: true });
    expect(r.meta.mode).toBe("llm");
    expect(r.meta.model).toBe("mock-model");
    expect(p.calls).toBe(1);
  });

  it("retries once with validation errors, then succeeds", async () => {
    const p = mockProvider(invalid, valid);
    const r = await generateNarrative(spec, p, { useAI: true });
    expect(r.meta.mode).toBe("llm");
    expect(r.meta.validation.attempts).toBe(2);
    const secondPrompt = (p.generateJSON as ReturnType<typeof vi.fn>).mock.calls[1][1] as string;
    expect(secondPrompt).toMatch(/failed validation/);
  });

  it("falls back to deterministic after two invalid responses", async () => {
    const p = mockProvider(invalid, invalid);
    const r = await generateNarrative(spec, p, { useAI: true });
    expect(r.meta.mode).toBe("deterministic");
    expect(r.meta.fallbackReason).toMatch(/rejected after 2 attempt/);
    expect(r.sections).toEqual(spec.deterministic);
  });

  it("falls back when the provider throws", async () => {
    const r = await generateNarrative(spec, mockProvider(new Error("network down")), { useAI: true });
    expect(r.meta.mode).toBe("deterministic");
    // Raw provider error text is logged server-side, never returned to the client.
    expect(r.meta.fallbackReason).toMatch(/provider request failed/);
    expect(r.meta.fallbackReason).not.toMatch(/network down/);
  });

  it("does not call the provider when AI is not requested", async () => {
    const p = mockProvider(valid);
    const r = await generateNarrative(spec, p, { useAI: false });
    expect(p.calls).toBe(0);
    expect(r.meta.mode).toBe("deterministic");
  });
});
