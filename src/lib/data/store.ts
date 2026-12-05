import "server-only";
import seed from "@/data/seed.json";
import { decodeRecords, type EncodedRecords } from "./codec";
import type { GrantDataset } from "./grants-ingest";
import type { DataValidationReport, MonthKey, SchoolRecord } from "@/lib/types";

export interface Dataset {
  records: SchoolRecord[];
  report: DataValidationReport;
  grants: GrantDataset;
  months: MonthKey[];
  districts: string[];
  blocksByDistrict: Record<string, string[]>;
}

let cache: Dataset | null = null;

const districtSort = (a: string, b: string) => {
  const x = a.replace("District ", ""),
    y = b.replace("District ", "");
  return x.length - y.length || x.localeCompare(y);
};

/** Loads the generated seed once per server instance. */
export function getDataset(): Dataset {
  if (cache) return cache;
  const s = seed as unknown as { records: EncodedRecords; report: DataValidationReport; grants: GrantDataset };
  const records = decodeRecords(s.records);
  const months = [...new Set(records.map((r) => r.month))].sort();
  const blocksByDistrict: Record<string, string[]> = {};
  for (const r of records) {
    const list = (blocksByDistrict[r.district] ??= []);
    if (!list.includes(r.block)) list.push(r.block);
  }
  for (const k of Object.keys(blocksByDistrict)) blocksByDistrict[k].sort();
  cache = {
    records,
    report: s.report,
    grants: s.grants,
    months,
    districts: Object.keys(blocksByDistrict).sort(districtSort),
    blocksByDistrict,
  };
  return cache;
}

export function latestMonth(): MonthKey {
  const m = getDataset().months;
  return m[m.length - 1];
}
