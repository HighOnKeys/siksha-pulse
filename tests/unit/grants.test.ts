import { describe, expect, it } from "vitest";
import { computeGrantFinance, getGrantBundle, grantEvidence } from "@/lib/grants/compute";
import { parseMilestones } from "@/lib/data/grants-ingest";
import { loadDataset } from "./helpers";

const ds = loadDataset();
const g = ds.grants;

describe("grant ingestion", () => {
  it("loads three grants and all supporting rows", () => {
    expect(g.errors).toEqual([]);
    expect(g.profiles.map((p) => p.grantId)).toEqual(["GRANT_AA_2025", "GRANT_BB_2025", "GRANT_CC_2025"]);
    expect(g.finance).toHaveLength(45);
    expect(g.performance).toHaveLength(9);
    expect(g.evidence).toHaveLength(9);
    expect(g.profiles[0].coveredDistricts).toEqual(["District T", "District G", "District AK", "District S"]);
  });

  it("parses milestone summaries without inventing fields", () => {
    expect(parseMilestones("Monthly review completed: Completed (Program Manager) | Evidence pack prepared: At Risk (M&E Lead)")).toEqual([
      { name: "Monthly review completed", status: "Completed", owner: "Program Manager" },
      { name: "Evidence pack prepared", status: "At Risk", owner: "M&E Lead" },
    ]);
    expect(parseMilestones("")).toEqual([]);
    expect(parseMilestones("Something odd")[0].status).toBe("Not specified");
  });
});

describe("finance aggregation", () => {
  it("takes approved budget once per grant (not summed across months)", () => {
    for (const m of ["2025-07", "2025-08", "2025-09"]) expect(computeGrantFinance(g.finance, "GRANT_AA_2025", m)!.approvedBudget).toBe(425);
    expect(computeGrantFinance(g.finance, "GRANT_BB_2025", "2025-09")!.approvedBudget).toBe(359);
    expect(computeGrantFinance(g.finance, "GRANT_CC_2025", "2025-09")!.approvedBudget).toBe(316);
  });

  it("keeps monthly and cumulative utilization separate", () => {
    const sep = computeGrantFinance(g.finance, "GRANT_AA_2025", "2025-09")!;
    expect(sep.monthlyUtilized).toBe(96);
    expect(sep.cumulativeUtilized).toBe(341);
    expect(sep.cumulativeUtilizationRate).toBeCloseTo(341 / 425, 10);
    const jul = computeGrantFinance(g.finance, "GRANT_AA_2025", "2025-07")!;
    expect(jul.cumulativeUtilized).toBe(jul.monthlyUtilized);
  });

  it("flags broken cumulative chains and inconsistent supplied line rates", () => {
    const aug = computeGrantFinance(g.finance, "GRANT_AA_2025", "2025-08")!;
    const line = aug.lines.find((l) => l.budgetLine === "Monitoring and reporting")!;
    expect(line.expectedCumulative).toBe(34);
    expect(line.cumulativeUtilized).toBe(35);
    expect(line.chainConsistent).toBe(false);
    expect(aug.warnings.some((w) => w.includes("Monitoring and reporting"))).toBe(true);
    const jul = computeGrantFinance(g.finance, "GRANT_AA_2025", "2025-07")!;
    expect(jul.warnings.some((w) => /supplied line rate/.test(w))).toBe(true);
  });

  it("returns null for an unknown grant or month", () => {
    expect(computeGrantFinance(g.finance, "NOPE", "2025-09")).toBeNull();
    expect(computeGrantFinance(g.finance, "GRANT_AA_2025", "2025-12")).toBeNull();
  });
});

describe("grant performance and evidence", () => {
  it("recomputes supplied performance from raw PBL data", () => {
    const b = getGrantBundle(g, ds.records, "GRANT_AA_2025", "2025-07")!;
    const byMetric = Object.fromEntries(b.reconciliation.map((r) => [r.metric, r]));
    expect(byMetric["Sampled school records"].matches).toBe(true);
    expect(byMetric["Schools completed PBL"].recomputed).toBe("515");
    expect(byMetric["Total attendance"].matches).toBe(true);
    expect(byMetric["Attendance rate"].matches).toBe(true);
    // Supplied evidence rate divides by all sampled schools (341/661), not by PBL-conducting schools (341/515).
    expect(byMetric["Evidence submission rate"].matches).toBe(false);
    expect(byMetric["Evidence submission rate"].note).toMatch(/ALL sampled schools/);
  });

  it("links evidence by grant and month using exact relative paths", () => {
    const sep = grantEvidence(g.evidence, "GRANT_AA_2025", "2025-09");
    expect(sep.thisMonth.map((e) => e.recordId).sort()).toEqual(["NEWS_AA_01", "RECOG_AA_01"]);
    expect(sep.earlier.map((e) => e.recordId)).toEqual(["MEDIA_AA_01"]);
    expect(sep.thisMonth[0].publicUrl).toBe(`/evidence/${sep.thisMonth[0].relativePath}`);
    expect(grantEvidence(g.evidence, "GRANT_AA_2025", "2025-07").thisMonth).toEqual([]);
    expect(grantEvidence(g.evidence, "GRANT_CC_2025", "2025-09").thisMonth).toHaveLength(3);
  });

  it("every evidence asset maps to a file shipped in public/", async () => {
    const { existsSync } = await import("node:fs");
    const path = await import("node:path");
    for (const e of g.evidence) expect(existsSync(path.resolve(__dirname, "../../public", e.publicUrl.slice(1))), e.relativePath).toBe(true);
  });
});
