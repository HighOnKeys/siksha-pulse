/**
 * Import pipeline: data/raw/**.csv  →  validate + normalize  →  src/data/seed.json
 *
 *   npm run seed
 *
 * The app reads only the generated seed, so deployments never depend on
 * local file paths. Re-run after replacing any CSV in data/raw/.
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { ingestPblFiles } from "../src/lib/data/ingest";
import { ingestGrantFiles } from "../src/lib/data/grants-ingest";
import { encodeRecords } from "../src/lib/data/codec";

const root = process.cwd();
const pblDir = path.join(root, "data/raw/pbl");
const grantDir = path.join(root, "data/raw/grants");

const pblFiles = readdirSync(pblDir)
  .filter((f) => f.toLowerCase().endsWith(".csv"))
  .sort()
  .map((name) => ({ name, text: readFileSync(path.join(pblDir, name), "utf8") }));

if (pblFiles.length === 0) {
  console.error(`No CSV files found in ${pblDir}`);
  process.exit(1);
}

const { records, report } = ingestPblFiles(pblFiles);
const grants = ingestGrantFiles({
  finance: readFileSync(path.join(grantDir, "01_Grant_Profile_and_Finance.csv"), "utf8"),
  performance: readFileSync(path.join(grantDir, "02_Grant_Performance_and_Report_Material.csv"), "utf8"),
  evidence: readFileSync(path.join(grantDir, "03_Evidence_and_Media_Index.csv"), "utf8"),
});

mkdirSync(path.join(root, "src/data"), { recursive: true });
// generatedAt is pinned to the data content (not wall-clock) so the seed is reproducible.
report.generatedAt = "seed";
writeFileSync(path.join(root, "src/data/seed.json"), JSON.stringify({ version: 1, records: encodeRecords(records), report, grants }));

console.log(`PBL: ${report.recordsImported} imported, ${report.recordsRejected} rejected, ${report.duplicateRecords} duplicates`);
console.log(`     ${report.distinctSchools} schools · ${report.districts} districts · ${report.blocks} blocks · months ${report.months.join(", ")}`);
for (const c of report.checks) console.log(`     [${c.passed ? "ok" : "!!"}] ${c.label} — ${c.detail}`);
console.log(`Grants: ${grants.profiles.length} grants, ${grants.finance.length} finance rows, ${grants.performance.length} performance rows, ${grants.evidence.length} evidence assets, ${grants.errors.length} errors`);
if (report.recordsImported === 0) process.exit(1);
