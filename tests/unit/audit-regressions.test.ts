/**
 * Regression tests for defects found in the independent audit (see BUILD_PROGRESS.md).
 * Each guardrail case below PASSED validation before the fix.
 */
import { describe, expect, it, vi } from "vitest";
import { buildGrantSpec, buildReviewSpec } from "@/lib/ai/facts";
import { validateNarrative } from "@/lib/ai/guardrails";
import { generateNarrative } from "@/lib/ai/narrative";
import type { AIProvider } from "@/lib/ai/provider";
import { getGrantBundle } from "@/lib/grants/compute";
import { buildReviewSummary, getProgramView, normalizeFilters } from "@/lib/services/program";
import { computeMetrics, findEnrollmentOutliers, scopeFromFilters } from "@/lib/metrics/aggregate";
import { runConsistencyChecks } from "@/lib/data/ingest";
import { csvCell, toCsvText } from "@/lib/csv";
import { loadDataset, makeRecord } from "./helpers";

const ds = loadDataset();
const spec = buildGrantSpec(getGrantBundle(ds.grants, ds.records, "GRANT_AA_2025", "2025-09")!, ds.records, ds.months, "2025-09");
const ctx = { facts: spec.facts, requiredSectionKeys: spec.sectionPlan.map((s) => s.key), allowedEntities: spec.allowedEntities };
const withText = (key: string, text: string, factIds: string[]) => ({
  sections: spec.deterministic.map((s) => (s.key === key ? { ...s, paragraphs: [{ text, factIds }] } : s)),
});
const rejects = (key: string, text: string, factIds: string[]) => expect(validateNarrative(withText(key, text, factIds), ctx).ok, text).toBe(false);
const accepts = (key: string, text: string, factIds: string[]) => {
  const v = validateNarrative(withText(key, text, factIds), ctx);
  expect(v.issues, text).toEqual([]);
};

describe("guardrails: hidden numbers and identifiers", () => {
  it("numbers after class/grade lists are still checked", () => {
    rejects("outcomes", "PBL ran in Classes 6, 7 and 4500 new schools.", ["R2"]);
    rejects("outcomes", "Grade 8, 9999 students completed projects.", ["R2"]);
  });
  it("text inside square brackets is checked", () => rejects("outcomes", "Completion reached 93.5% [across 12,000 newly enrolled students].", ["R3"]));
  it("invented blocks, IDs and dates are rejected", () => {
    rejects("outcomes", "Block 777 completed PBL at 93.5%.", ["R3"]);
    rejects("overview", "This continues GRANT_ZZ_2099.", ["P1"]);
    rejects("period", "The grant was extended to 2027-12-31.", ["P2"]);
    rejects("period", "The next report is due in March 2027.", ["P4"]);
  });
  it("real grant identifiers and dates from facts are accepted", () => accepts("period", "GRANT_AA_2025 runs from 2025-07-01 to 2025-09-30.", ["P1", "P2"]));
});

describe("guardrails: number semantics", () => {
  it("a number must come from a fact the paragraph cites", () => rejects("finance", "Approved budget was 661 units.", ["T1"]));
  it("units must be compatible", () => rejects("attendance", "Attendance was 96%.", ["F2", "R8"]));
  it("direction must agree with the sign of the change", () => {
    rejects("outcomes", "Attendance fell by 6.9 pp month over month.", ["C1"]);
    rejects("outcomes", "Attendance changed by -6.9 pp.", ["C1"]);
    accepts("outcomes", "Attendance rose by 6.9 pp month over month.", ["C1"]);
  });
  it("loose rounding of small values is rejected", () => rejects("outcomes", "The completion ratio was 0.9 and the evidence ratio 0.8.", ["R3", "R5"]));
  it("consistent rounding of a cited value is accepted", () => accepts("outcomes", "Completion was about 94% of school records.", ["R3"]));
  it("number words and multiplicative/superlative claims are rejected", () => {
    rejects("outcomes", "Completion doubled compared with last year.", ["R3"]);
    rejects("outcomes", "Three hundred new schools joined.", ["R2"]);
    rejects("outcomes", "This is the highest completion ever recorded.", ["R3"]);
  });
  it("every paragraph must cite a fact, even without digits", () => rejects("outcomes", "Completion improved strongly.", []));
});

describe("guardrails: entities, causality, media, markup, structure", () => {
  it("district mentions are checked case-insensitively and in lists", () => {
    rejects("overview", "district Q had no PBL.", ["P3"]);
    rejects("overview", "Districts B and C reported strong results.", ["P3"]);
    rejects("overview", "The Q district reported strong results.", ["P3"]);
    accepts("overview", "Covered districts are District T, District G, District AK and District S.", ["P3"]);
  });
  it("a district review cannot mention other districts", () => {
    const rs = buildReviewSpec(buildReviewSummary(ds, { month: "2025-09", district: "District A" }));
    const rctx = { facts: rs.facts, requiredSectionKeys: rs.sectionPlan.map((s) => s.key), allowedEntities: rs.allowedEntities };
    const bad = { sections: rs.deterministic.map((s, i) => (i === 0 ? { ...s, paragraphs: [{ text: "District B and District C performed similarly.", factIds: ["O1"] }] } : s)) };
    expect(validateNarrative(bad, rctx).ok).toBe(false);
  });
  it("invented school names and codes are rejected", () => {
    rejects("outcomes", "School ZZZZ was the top performer.", ["R2"]);
    rejects("outcomes", "SYN-999-ZZZ reported attendance.", ["R2"]);
  });
  it("wider causal vocabulary is rejected", () => {
    for (const t of ["Completion rose because the orientation worked.", "Gains owing to the kits.", "The grant contributed to gains.", "Orientation boosted completion.", "Mentoring helped completion."]) rejects("outcomes", t, ["R3"]);
  });
  it("media-reality claims cannot hide behind a nearby 'not'", () => {
    rejects("evidence_refs", "Not staged, real field photographs confirm student work.", ["E-NEWS_AA_01"]);
    rejects("evidence_refs", "The Times of India featured the program and the press praised it.", ["E-NEWS_AA_01"]);
    accepts("evidence_refs", "These are synthetic assets, not real field photographs.", ["E-NEWS_AA_01"]);
  });
  it("markup and links are rejected", () => {
    rejects("outcomes", "See [details](javascript:alert(1)).", ["R3"]);
    rejects("outcomes", "<img src=x onerror=alert(1)> completion", ["R3"]);
  });
  it("duplicate sections are rejected", () => {
    const v = validateNarrative({ sections: [...spec.deterministic, spec.deterministic[0]] }, ctx);
    expect(v.issues.join()).toMatch(/Duplicate section/);
  });
});

describe("narrative pipeline", () => {
  const llmOut = { sections: spec.deterministic.map((s) => ({ ...s, heading: "Completion doubled due to the grant in District Z — 99% success" })) };
  const provider = (impl: AIProvider["generateJSON"]): AIProvider => ({ id: "anthropic", model: "mock", generateJSON: vi.fn(impl) });

  it("headings always come from the section plan, never from the model", async () => {
    const r = await generateNarrative(spec, provider(async () => llmOut), { useAI: true });
    expect(r.meta.mode).toBe("llm");
    expect(r.sections.map((s) => s.heading)).toEqual(spec.sectionPlan.map((s) => s.heading));
  });
  it("a hanging provider falls back within the overall budget", async () => {
    const t0 = Date.now();
    const r = await generateNarrative(spec, provider(() => new Promise(() => {})), { useAI: true, budgetMs: 200 });
    expect(r.meta.mode).toBe("deterministic");
    expect(r.meta.fallbackReason).toMatch(/timed out/);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
  it("client-facing errors never include raw provider messages; 400s are not retried", async () => {
    const gen = vi.fn(async () => {
      throw new Error("Gemini API error 400 secret-request-id-123");
    });
    const r = await generateNarrative(spec, { id: "gemini", model: "m", generateJSON: gen }, { useAI: true });
    expect(gen).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(r.meta)).not.toMatch(/secret-request-id/);
  });
});

describe("metrics: grade/subject scope reaches school rows and school status", () => {
  it("school rows follow the grade/subject filter", () => {
    const v = getProgramView(ds, normalizeFilters(ds, { month: "2025-09", district: "District AA", grade: "7", subject: "math" }));
    for (const row of v.schools) {
      const r = ds.records.find((x) => x.id === row.id)!;
      expect(row.enrollment).toBe(r.enrollment[7]);
      expect(row.attendance).toBe(r.attendance[7].math);
    }
    const dist = Object.values(v.metrics.schoolRiskDistribution).reduce((a, b) => a + b, 0);
    expect(dist).toBe(v.metrics.totalSchools);
  });
  it("unfiltered school status equals the supplied status", () => {
    const m = computeMetrics(ds.records.filter((r) => r.month === "2025-09"), "2025-09", scopeFromFilters({}));
    const supplied = { "On Track": 0, Behind: 0, "At Risk": 0, Critical: 0 } as Record<string, number>;
    for (const r of ds.records) if (r.month === "2025-09") supplied[r.supplied.riskStatus]++;
    for (const k of Object.keys(supplied) as (keyof typeof m.schoolRiskDistribution)[]) expect(m.schoolRiskDistribution[k]).toBe(supplied[k]);
  });
  it("a school with zero enrollment in scope is No Data, not Critical", () => {
    const r = makeRecord({ enr: 0, att: 0 });
    const m = computeMetrics([r], r.month, scopeFromFilters({ grade: 6 }));
    expect(m.schoolRiskDistribution["No Data"]).toBe(1);
  });
});

describe("data quality: enrollment outliers", () => {
  it("detects the four extreme class enrollments in the supplied data", () => {
    const sept = findEnrollmentOutliers(ds.records.filter((r) => r.month === "2025-09"), undefined);
    expect(new Set(sept.map((o) => `${o.schoolCode}/${o.grade}`))).toEqual(new Set(["SYN-1266-ABWR/6", "SYN-2219-ADHI/7", "SYN-1417-ACCM/8", "SYN-302-AALP/6"]));
    expect(runConsistencyChecks(ds.records).find((c) => c.id === "enrollment-outliers")?.passed).toBe(false);
  });
  it("District AA's Critical status is shown with its outlier sensitivity", () => {
    const v = getProgramView(ds, normalizeFilters(ds, { month: "2025-09", district: "District AA" }));
    expect(v.risk.overallStatus).toBe("Critical");
    expect(v.dataQuality.outliers.map((o) => o.schoolCode)).toEqual(["SYN-302-AALP"]);
    expect(v.dataQuality.attendanceExcludingOutliers?.value).toBeGreaterThan(0.59);
    expect(v.dataQuality.statusExcludingOutliers).toBe("At Risk");
    expect(v.insights.some((i) => i.id === "outlier-District AA")).toBe(true);
  });
  it("an outlier outside the selected grade is not reported", () => {
    const v = getProgramView(ds, normalizeFilters(ds, { month: "2025-09", district: "District AA", grade: "7" }));
    expect(v.dataQuality.outliers).toEqual([]);
  });
  it("grant reports flag the outlier in covered districts (Grant AA covers District S)", () => {
    expect(spec.facts.find((f) => f.id === "Q1")?.display).toContain("SYN-1417-ACCM");
  });
});

describe("filters: combined selections", () => {
  it("a block without a district resolves its district; mismatched block is dropped", () => {
    const f = normalizeFilters(ds, { block: "District AA - Block 001" });
    expect(f.district).toBe("District AA");
    expect(normalizeFilters(ds, { district: "District B", block: "District AA - Block 001" }).block).toBeUndefined();
  });
  it("invalid values are ignored rather than producing empty scopes", () => {
    const f = normalizeFilters(ds, { month: "2031-01", district: "District ZZ", grade: "9", subject: "art" });
    expect(f).toEqual({ month: "2025-09", district: undefined, block: undefined, grade: undefined, subject: undefined });
  });
});

describe("CSV export", () => {
  it("neutralises spreadsheet formulas but keeps negative numbers", () => {
    expect(csvCell('=HYPERLINK("http://x","y")')).toBe(`"'=HYPERLINK(""http://x"",""y"")"`);
    expect(csvCell("+cmd")).toBe("'+cmd");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("-4.2")).toBe("-4.2");
    expect(csvCell(-4.2)).toBe("-4.2");
    expect(toCsvText(["a", "b"], [["x,y", "line\rbreak"]])).toBe('a,b\n"x,y","line\rbreak"');
  });
});
