import { describe, expect, it } from "vitest";
import {
  aggregateBlocks,
  aggregateDistricts,
  changeOf,
  compareMetrics,
  computeMetrics,
  filterRecords,
  gradeBreakdown,
  scopeFromFilters,
  subjectBreakdown,
} from "@/lib/metrics/aggregate";
import { getProgramView, normalizeFilters } from "@/lib/services/program";
import { loadDataset, makeRecord } from "./helpers";

const ds = loadDataset();
const sep = filterRecords(ds.records, { month: "2025-09" });

describe("program KPIs (independently verified in Python audit)", () => {
  it("September totals", () => {
    const m = computeMetrics(sep, "2025-09");
    expect(m.totalSchools).toBe(2300);
    expect(m.participatingSchools).toBe(2119);
    expect(m.participation.value).toBeCloseTo(2119 / 2300, 10);
    expect(m.evidence.denominator).toBe(2119);
    expect(m.evidence.value).toBeCloseTo(0.8183, 4);
    expect(m.totalEnrollment).toBe(402142);
    expect(m.totalAttendance).toBe(487336);
    expect(m.attendance.value).toBeCloseTo(487336 / (2 * 402142), 10);
  });

  it("July totals", () => {
    const m = computeMetrics(filterRecords(ds.records, { month: "2025-07" }), "2025-07");
    expect(m.participatingSchools).toBe(1687);
    expect(m.totalAttendance).toBe(349528);
    expect(m.attendance.value).toBeCloseTo(0.4346, 4);
  });

  it("evidence uses conducting schools as denominator", () => {
    const recs = [
      makeRecord({ schoolCode: "A", pblConducted: true, evidenceSubmitted: true }),
      makeRecord({ schoolCode: "B", pblConducted: true, evidenceSubmitted: false }),
      makeRecord({ schoolCode: "C", pblConducted: false, evidenceSubmitted: false }),
    ];
    const m = computeMetrics(recs, "2025-09");
    expect(m.participation.value).toBeCloseTo(2 / 3);
    expect(m.evidence.value).toBe(0.5);
  });

  it("aggregates weighted rates, not averages of percentages", () => {
    // School A: 90/100 per session; School B: 1/10 per session.
    const a = makeRecord({ schoolCode: "A", enr: 100, att: 90 });
    const b = makeRecord({ schoolCode: "B", enr: 10, att: 1 });
    const m = computeMetrics([a, b], "2025-09");
    const weighted = (90 * 6 + 1 * 6) / (2 * 3 * 110);
    expect(m.attendance.value).toBeCloseTo(weighted, 10);
    expect(m.attendance.value).not.toBeCloseTo((0.9 + 0.1) / 2, 3);
  });

  it("returns null (not 0) for zero denominators", () => {
    const empty = computeMetrics([], "2025-09");
    expect(empty.participation.value).toBeNull();
    expect(empty.evidence.value).toBeNull();
    expect(empty.attendance.value).toBeNull();
    const none = computeMetrics([makeRecord({ pblConducted: false, evidenceSubmitted: false })], "2025-09");
    expect(none.evidence.value).toBeNull();
    expect(none.participation.value).toBe(0);
  });
});

describe("grade and subject scoping", () => {
  it("uses grade enrollment and only that grade's sessions", () => {
    const m = computeMetrics(sep, "2025-09", scopeFromFilters({ grade: 7 }));
    const enr = sep.reduce((s, r) => s + r.enrollment[7], 0);
    const att = sep.reduce((s, r) => s + r.attendance[7].science + r.attendance[7].math, 0);
    expect(m.totalEnrollment).toBe(enr);
    expect(m.attendance.value).toBeCloseTo(att / (2 * enr), 10);
  });

  it("uses one session per student for a single subject", () => {
    const m = computeMetrics(sep, "2025-09", scopeFromFilters({ subject: "math" }));
    const enr = sep.reduce((s, r) => s + r.enrollment[6] + r.enrollment[7] + r.enrollment[8], 0);
    const att = sep.reduce((s, r) => s + r.attendance[6].math + r.attendance[7].math + r.attendance[8].math, 0);
    expect(m.attendanceSeatSessions).toBe(enr);
    expect(m.attendance.value).toBeCloseTo(att / enr, 10);
  });

  it("grade + subject combined", () => {
    const m = computeMetrics(sep, "2025-09", scopeFromFilters({ grade: 8, subject: "science" }));
    const enr = sep.reduce((s, r) => s + r.enrollment[8], 0);
    const att = sep.reduce((s, r) => s + r.attendance[8].science, 0);
    expect(m.attendance.value).toBeCloseTo(att / enr, 10);
  });

  it("grade breakdown attendance re-aggregates to the overall rate", () => {
    const g = gradeBreakdown(sep);
    const att = g.reduce((s, x) => s + x.attendance, 0);
    const seats = g.reduce((s, x) => s + x.seatSessions, 0);
    expect(att / seats).toBeCloseTo(computeMetrics(sep, "2025-09").attendance.value!, 10);
    expect(subjectBreakdown(sep)).toHaveLength(2);
  });
});

describe("filters", () => {
  it("combines month, district and block filters", () => {
    const f = normalizeFilters(ds, { month: "2025-08", district: "District J", block: ds.blocksByDistrict["District J"][0], grade: "6", subject: "math" });
    expect(f).toMatchObject({ month: "2025-08", district: "District J", grade: 6, subject: "math" });
    const view = getProgramView(ds, f);
    const expected = ds.records.filter((r) => r.month === "2025-08" && r.block === f.block);
    expect(view.metrics.totalSchools).toBe(expected.length);
    expect(view.schools).toHaveLength(expected.length);
    expect(view.trend).toHaveLength(3);
  });

  it("drops invalid filter values and defaults to the latest month", () => {
    const f = normalizeFilters(ds, { month: "2031-01", district: "District ZZ", grade: "9", subject: "art" });
    expect(f).toEqual({ month: "2025-09", district: undefined, block: undefined, grade: undefined, subject: undefined });
  });

  it("a block filter implies its district", () => {
    const block = ds.blocksByDistrict["District K"][2];
    expect(normalizeFilters(ds, { block }).district).toBe("District K");
  });

  it("rejects a block that is not in the selected district", () => {
    const f = normalizeFilters(ds, { district: "District A", block: ds.blocksByDistrict["District K"][0] });
    expect(f.block).toBeUndefined();
  });
});

describe("month-over-month", () => {
  it("distinguishes percentage points from relative change", () => {
    const c = changeOf(0.6, 0.5, "rate");
    expect(c.absoluteChange).toBeCloseTo(10, 10); // +10 pp
    expect(c.relativeChange).toBeCloseTo(20, 10); // +20 %
    expect(changeOf(120, 100, "count")).toMatchObject({ absoluteChange: 20, relativeChange: 20 });
    expect(changeOf(0.5, null, "rate").absoluteChange).toBeNull();
    expect(changeOf(0.5, 0, "rate").relativeChange).toBeNull();
  });

  it("program-level Aug → Sep comparison", () => {
    const a = computeMetrics(filterRecords(ds.records, { month: "2025-08" }), "2025-08");
    const b = computeMetrics(sep, "2025-09");
    const c = compareMetrics(b, a);
    expect(c.previousMonth).toBe("2025-08");
    expect(c.participation.absoluteChange).toBeCloseTo(((2119 - 1899) / 2300) * 100, 8);
  });
});

describe("geography aggregation", () => {
  const districts = aggregateDistricts(ds.records, { month: "2025-09" }, ds.months);
  const blocks = aggregateBlocks(ds.records, { month: "2025-09" }, ds.months);

  it("covers every district and block exactly once", () => {
    expect(districts).toHaveLength(38);
    expect(blocks).toHaveLength(395);
    expect(districts.reduce((s, d) => s + d.metrics.totalSchools, 0)).toBe(2300);
    expect(blocks.reduce((s, b) => s + b.metrics.totalSchools, 0)).toBe(2300);
  });

  it("district numerators equal the sum of their blocks", () => {
    const j = districts.find((d) => d.name === "District J")!;
    const jb = blocks.filter((b) => b.district === "District J");
    expect(jb.reduce((s, b) => s + b.metrics.participatingSchools, 0)).toBe(j.metrics.participatingSchools);
    expect(jb.reduce((s, b) => s + b.metrics.totalAttendance, 0)).toBe(j.metrics.totalAttendance);
  });

  it("is ranked by priority level then gap score", () => {
    const lv = districts.map((d) => Number(d.risk.priority.slice(1)));
    expect(lv).toEqual([...lv].sort((a, b) => a - b));
    expect(districts[0].previous).not.toBeNull();
  });
});
