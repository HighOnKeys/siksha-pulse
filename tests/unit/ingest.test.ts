import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ingestPblFiles, parseDeclaredGrades, parseDeclaredSubjects, parsePblCsv } from "@/lib/data/ingest";
import { decodeRecords, encodeRecords } from "@/lib/data/codec";
import { PBL_COLUMNS } from "@/lib/data/columns";
import { loadDataset } from "./helpers";

const header = Object.values(PBL_COLUMNS)
  .map((h) => (h.includes(",") ? `"${h}"` : h))
  .join(",");
const goodRow = `2025-09,2025-09-08 09:17:00,School X,SYN-1-X,District A,District A - Block 001,Yes,Yes,"Classes 6, 7 and 8",Math and Science,10,5,5,10,5,5,10,5,5,30,30,0.5,At Risk`;

describe("CSV ingestion", () => {
  it("imports all three monthly files without rejections", () => {
    const { records, report } = loadDataset();
    expect(records).toHaveLength(6900);
    expect(report.recordsImported).toBe(6900);
    expect(report.recordsRejected).toBe(0);
    expect(report.duplicateRecords).toBe(0);
    expect(report.distinctSchools).toBe(2300);
    expect(report.districts).toBe(38);
    expect(report.blocks).toBe(395);
    expect(report.months).toEqual(["2025-07", "2025-08", "2025-09"]);
  });

  it("verifies supplied derived columns against raw values", () => {
    const { report } = loadDataset();
    const byId = Object.fromEntries(report.checks.map((c) => [c.id, c]));
    for (const id of ["derived-enrollment", "derived-attendance", "derived-rate", "derived-risk", "evidence-logic", "attendance-logic", "school-set"]) {
      expect(byId[id].passed, id).toBe(true);
    }
    // Known data issue: declared classes/subjects don't match non-zero session attendance.
    expect(byId["declaration-mismatch"].passed).toBe(false);
  });

  it("normalizes categorical answers", () => {
    expect(parseDeclaredGrades("Classes 6, 7 and 8")).toEqual([6, 7, 8]);
    expect(parseDeclaredGrades("Classes 6 and 8")).toEqual([6, 8]);
    expect(parseDeclaredGrades("Not conducted")).toEqual([]);
    expect(parseDeclaredSubjects("Math and Science")).toEqual(["science", "math"]);
    expect(parseDeclaredSubjects("Not applicable")).toEqual([]);
  });

  it("keeps source file and row for every record", () => {
    const { records } = loadDataset();
    const r = records.find((x) => x.month === "2025-07")!;
    expect(r.source.file).toBe("PBL_School_Response_Data_July_2025.csv");
    expect(r.source.row).toBe(1);
    expect(r.id).toBe(`2025-07:${r.schoolCode}`);
  });

  it("rejects a file with missing required columns", () => {
    const res = parsePblCsv("Reporting Month,Timestamp\n2025-09,x", "bad.csv");
    expect(res.records).toHaveLength(0);
    expect(res.errors[0].message).toMatch(/missing required column/);
  });

  it("rejects rows with missing values instead of treating them as zero", () => {
    const missing = goodRow.replace(",10,5,5,10", ",,5,5,10");
    const res = parsePblCsv(`${header}\n${goodRow}\n${missing}`, "m.csv");
    expect(res.records).toHaveLength(1);
    expect(res.errors.some((e) => e.row === 2 && /Missing value/.test(e.message))).toBe(true);
    expect(res.missing.enr6).toBe(1);
  });

  it("rejects invalid values with a readable message", () => {
    const bad = goodRow.replace(",Yes,Yes,", ",Maybe,Yes,");
    const res = parsePblCsv(`${header}\n${bad}`, "b.csv");
    expect(res.records).toHaveLength(0);
    expect(res.errors[0].message).toMatch(/conducted/);
  });

  it("detects duplicate school-month records across files", () => {
    const text = `${header}\n${goodRow}`;
    const { records, report } = ingestPblFiles([
      { name: "a.csv", text },
      { name: "b.csv", text },
    ]);
    expect(records).toHaveLength(1);
    expect(report.duplicateRecords).toBe(1);
    expect(report.recordsRejected).toBe(1);
  });

  it("handles a UTF-8 BOM and an empty file gracefully", () => {
    expect(parsePblCsv(`﻿${header}\n${goodRow}`, "bom.csv").records).toHaveLength(1);
    const empty = parsePblCsv("", "empty.csv");
    expect(empty.records).toHaveLength(0);
    expect(empty.errors.length).toBeGreaterThan(0);
  });

  it("round-trips through the compact seed codec and matches the committed seed", () => {
    const { records } = loadDataset();
    expect(decodeRecords(encodeRecords(records))).toEqual(records);
    const seed = JSON.parse(readFileSync(path.resolve(__dirname, "../../src/data/seed.json"), "utf8"));
    expect(decodeRecords(seed.records)).toEqual(records);
  });
});
