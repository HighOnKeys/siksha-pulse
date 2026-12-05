import { describe, expect, it } from "vitest";
import { answerQuestion, classifyIntent, detectMonths, SUGGESTED_QUESTIONS } from "@/lib/assistant/router";
import { buildReviewSummary, proposedDueDate } from "@/lib/services/program";
import { loadDataset } from "./helpers";

const ds = loadDataset();

describe("assistant routing", () => {
  it.each([
    ["Which districts have the largest evidence gaps?", "evidence_gaps"],
    ["What changed between July and September?", "change"],
    ["Which blocks require immediate attention?", "blocks_attention"],
    ["Explain why District AA is At Risk", "explain_district"],
    ["Summarize September program performance", "summarize_month"],
    ["Generate a grant reporting section for Grant BB", "grant_section"],
    ["What are the most important discussion points?", "discussion"],
    ["What were the girls' test scores?", "unsupported"],
    ["Tell me a joke", "unsupported"],
  ])("%s → %s", (q, intent) => {
    expect(classifyIntent(q)).toBe(intent);
  });

  it("detects months", () => {
    expect(detectMonths("between July and September")).toEqual(["2025-07", "2025-09"]);
  });

  it("answers every suggested question with source facts", () => {
    for (const q of SUGGESTED_QUESTIONS) {
      const a = answerQuestion(ds, q, "2025-09");
      expect(a.supported, q).toBe(true);
      expect(a.paragraphs.length, q).toBeGreaterThan(0);
    }
  });

  it("refuses unknown districts and out-of-scope data", () => {
    expect(answerQuestion(ds, "Explain why District ZZ is at risk").supported).toBe(false);
    const a = answerQuestion(ds, "How did girls perform on test scores?");
    expect(a.supported).toBe(false);
    expect(a.paragraphs[0]).toMatch(/does not contain/);
  });

  it("explains a district with the engine's numbers", () => {
    const a = answerQuestion(ds, "Explain why District AA is classified as it is", "2025-09");
    expect(a.title).toMatch(/District AA — Critical/);
    expect(a.facts).toHaveLength(3);
  });
});

describe("review summary and actions", () => {
  it("builds every review section and labels actions as proposed", () => {
    const r = buildReviewSummary(ds, { month: "2025-09" });
    expect(r.sections.overview).toMatch(/2,119 of 2,300|2119 of 2300/);
    expect(r.sections.changes).toHaveLength(3);
    expect(r.sections.actions.length).toBeGreaterThanOrEqual(3);
    for (const a of r.sections.actions) {
      expect(a.proposedStatus).toBe("Proposed");
      expect(a.supportingMetric.length).toBeGreaterThan(0);
    }
  });

  it("derives due dates from the reporting month, not the clock", () => {
    expect(proposedDueDate("2025-09", "P1")).toBe("2025-10-14");
    expect(proposedDueDate("2025-02", "P3")).toBe("2025-03-30");
  });

  it("first month has no comparison", () => {
    expect(buildReviewSummary(ds, { month: "2025-07" }).sections.changes[0]).toMatch(/first reporting month/);
  });
});
