import { describe, expect, it } from "vitest";
import { assessIndicator, assessMetrics, classifyRisk, gapToTarget, rankByPriority, worstStatus } from "@/lib/metrics/risk";
import type { ProgramMetrics, RiskAssessment } from "@/lib/types";
import { computeMetrics } from "@/lib/metrics/aggregate";
import { makeRecord } from "./helpers";

describe("risk thresholds", () => {
  it.each([
    [1, "On Track"],
    [0.75, "On Track"],
    [0.7499, "Behind"],
    [0.74999, "Behind"],
    [0.6, "Behind"],
    [0.5999, "At Risk"],
    [0.59999, "At Risk"],
    [0.35, "At Risk"],
    [0.3499, "Critical"],
    [0.34999, "Critical"],
    [0, "Critical"],
  ] as const)("%f → %s", (v, s) => {
    expect(classifyRisk(v)).toBe(s);
  });

  it("returns No Data for missing values", () => {
    expect(classifyRisk(null)).toBe("No Data");
    expect(classifyRisk(undefined)).toBe("No Data");
    expect(classifyRisk(Number.NaN)).toBe("No Data");
  });

  it("computes gap to target in percentage points", () => {
    expect(gapToTarget(0.6)).toBeCloseTo(15, 10);
    expect(gapToTarget(0.9)).toBe(0);
    expect(gapToTarget(null)).toBeNull();
  });

  it("worst status ignores No Data", () => {
    expect(worstStatus(["On Track", "Behind", "No Data"])).toBe("Behind");
    expect(worstStatus(["No Data"])).toBe("No Data");
  });
});

describe("assessments", () => {
  it("explains classification with numerator, denominator and band", () => {
    const a = assessIndicator("evidence", { numerator: 50, denominator: 100, value: 0.5 });
    expect(a.status).toBe("At Risk");
    expect(a.gapToTarget).toBeCloseTo(25);
    expect(a.explanation).toContain("50.0%");
    expect(a.explanation).toContain("50 of 100");
    expect(a.followUp.length).toBeGreaterThan(10);
  });

  it("handles zero denominators without dividing by zero", () => {
    const a = assessIndicator("evidence", { numerator: 0, denominator: 0, value: null });
    expect(a.status).toBe("No Data");
    expect(a.explanation).toMatch(/cannot be calculated/);
  });

  it("overall status is the worst indicator and drives priority", () => {
    // participation 100%, evidence 100%, attendance 20% → Critical
    const m = computeMetrics([makeRecord({ enr: 10, att: 2 })], "2025-09");
    const r = assessMetrics(m);
    expect(r.overallStatus).toBe("Critical");
    expect(r.priority).toBe("P1");
    expect(r.smallSample).toBe(true);
    expect(r.explanation).toMatch(/attendance is 20.0%/);
  });
});

describe("priority ranking", () => {
  const item = (name: string, priority: RiskAssessment["priority"], gapScore: number, totalSchools: number) => ({
    name,
    risk: { priority, gapScore } as RiskAssessment,
    metrics: { totalSchools } as ProgramMetrics,
  });
  it("orders by priority level, then gap score, then school count", () => {
    const ranked = rankByPriority([
      item("behind-big-gap", "P3", 40, 50),
      item("critical-small-gap", "P1", 20, 5),
      item("critical-big-gap-small", "P1", 60, 5),
      item("critical-big-gap-large", "P1", 60, 30),
      item("atrisk", "P2", 10, 10),
    ]);
    expect(ranked.map((r) => r.name)).toEqual(["critical-big-gap-large", "critical-big-gap-small", "critical-small-gap", "atrisk", "behind-big-gap"]);
  });
  it("does not mutate its input", () => {
    const input = [item("a", "P4", 0, 1), item("b", "P1", 1, 1)];
    rankByPriority(input);
    expect(input[0].name).toBe("a");
  });
});
