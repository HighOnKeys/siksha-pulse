import { expect, test, type Page } from "@playwright/test";

/**
 * AI-disabled verification. Run against a server with no AI credentials, e.g.:
 *   env -u ANTHROPIC_API_KEY -u GEMINI_API_KEY AI_PROVIDER=none npx next start -p 3100
 *   E2E_PORT=3100 npx playwright test tests/e2e/ai-disabled.spec.ts
 * Expected numbers come from an independent Python recomputation of the raw CSVs,
 * not from the application.
 */

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

async function download(page: Page, click: () => Promise<unknown>) {
  const [dl] = await Promise.all([page.waitForEvent("download"), click()]);
  const path = await dl.path();
  const fs = await import("node:fs/promises");
  return { name: dl.suggestedFilename(), text: await fs.readFile(path!, "utf8") };
}

async function stubPrint(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __printed: number }).__printed = 0;
    window.print = () => {
      (window as unknown as { __printed: number }).__printed++;
    };
  });
}
const printed = (page: Page) => page.evaluate(() => (window as unknown as { __printed: number }).__printed);

test("AI is reported as disabled and nothing claims otherwise", async ({ page, request }) => {
  const s = await (await request.get("/api/ai/status")).json();
  expect(s.enabled).toBe(false);
  expect(s.provider).toBe("none");
  await page.goto("/");
  await expect(page.getByTestId("ai-status")).toContainText(/AI off/i);
});

test("dashboard: all seven KPIs for each month", async ({ page }) => {
  await page.goto("/");
  const expectMonth = async (schools: string, part: string, ev: string, att: string, rate: string) => {
    await expect(page.getByTestId("kpi-total-schools-value")).toHaveText("2,300");
    await expect(page.getByTestId("kpi-participating-value")).toHaveText(schools);
    await expect(page.getByTestId("kpi-participation-value")).toHaveText(part);
    await expect(page.getByTestId("kpi-evidence-value")).toHaveText(ev);
    await expect(page.getByTestId("kpi-enrollment-value")).toHaveText("4,02,142");
    await expect(page.getByTestId("kpi-attendance-total-value")).toHaveText(att);
    await expect(page.getByTestId("kpi-attendance-value")).toHaveText(rate);
  };
  await expectMonth("2,119", "92.1%", "81.8%", "4,87,336", "60.6%");
  await page.getByTestId("overview-month").selectOption("2025-08");
  await expectMonth("1,899", "82.6%", "73.5%", "4,18,667", "52.1%");
  await page.getByTestId("overview-month").selectOption("2025-07");
  await expectMonth("1,687", "73.3%", "63.7%", "3,49,528", "43.5%");
  await expect(page.getByText("No prior month").first()).toBeVisible(); // July has no previous month
});

test("filters: single, combined and reset", async ({ page }) => {
  await page.goto("/program");
  await page.getByTestId("filter-month").selectOption("2025-07");
  await page.getByTestId("filter-grade").selectOption("6");
  await expect(page.getByTestId("kpi-enrollment-value")).toHaveText("1,42,699");
  await expect(page.getByTestId("kpi-attendance-value")).toHaveText("41.4%");
  await page.getByTestId("filter-reset").click();
  await page.getByTestId("filter-month").selectOption("2025-09");
  await page.getByTestId("filter-subject").selectOption("math");
  await expect(page.getByTestId("kpi-attendance-total-value")).toHaveText("2,43,399");
  await expect(page.getByTestId("kpi-attendance-value")).toHaveText("60.5%");
  // month + district + grade + subject together
  await page.getByTestId("filter-district").selectOption("District J");
  await page.getByTestId("filter-grade").selectOption("8");
  await page.getByTestId("filter-subject").selectOption("science");
  await expect(page.getByTestId("kpi-total-schools-value")).toHaveText("205");
  await expect(page.getByTestId("kpi-participation-value")).toHaveText("96.1%");
  await expect(page.getByTestId("kpi-evidence-value")).toHaveText("86.3%");
  await expect(page.getByTestId("kpi-enrollment-value")).toHaveText("12,625");
  await expect(page.getByTestId("kpi-attendance-total-value")).toHaveText("8,729");
  await expect(page.getByTestId("kpi-attendance-value")).toHaveText("69.1%");
  // month + district + block
  await page.getByTestId("filter-reset").click();
  await page.getByTestId("filter-month").selectOption("2025-08");
  await page.getByTestId("filter-district").selectOption("District L");
  await page.getByTestId("filter-block").selectOption("District L - Block 012");
  await expect(page.getByTestId("kpi-total-schools-value")).toHaveText("2");
  await expect(page.getByTestId("kpi-attendance-value")).toHaveText("82.7%");
  await page.getByTestId("filter-reset").click();
  await expect(page.getByTestId("kpi-total-schools-value")).toHaveText("2,300");
  await expect(page.getByTestId("filter-month")).toHaveValue("2025-08"); // reset keeps the month
});

test("district/block comparison: sort, search, drill-down, CSV export", async ({ page }) => {
  await page.goto("/program?month=2025-09");
  const table = page.getByTestId("district-table");
  await expect(table.locator("tbody tr")).not.toHaveCount(0);
  const csv = await download(page, () => table.getByRole("button", { name: "CSV" }).click());
  expect(csv.name).toMatch(/\.csv$/);
  const lines = csv.text.trim().split("\n");
  expect(lines.length).toBe(39); // header + 38 districts
  expect(lines[0]).toContain("Attendance");
  await table.getByRole("textbox").fill("District AA");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await table.locator("tbody tr").first().click();
  await expect(page).toHaveURL(/district=District\+AA/);
  await expect(page.getByRole("tab", { name: /Blocks/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("block-table").locator("tbody tr")).toHaveCount(6);
  await page.getByTestId("block-table").locator("tbody tr").first().click();
  await expect(page).toHaveURL(/block=/);
  await expect(page.getByRole("tab", { name: /Schools/ })).toHaveAttribute("aria-selected", "true");
  const schools = await download(page, () => page.getByTestId("school-table").getByRole("button", { name: "CSV" }).click());
  expect(schools.text.split("\n")[0]).toContain("School code");
});

test("risk engine page works without AI and exports", async ({ page }) => {
  await page.goto("/risk?month=2025-09");
  await expect(page.getByText("≥ 75%").first()).toBeVisible();
  const table = page.getByTestId("priority-table");
  await expect(table.locator("tbody tr").first()).toContainText("Critical");
  const csv = await download(page, () => table.getByRole("button", { name: "CSV" }).click());
  expect(csv.text.split("\n").length).toBeGreaterThan(3);
  await page.getByLabel("Level").selectOption("block");
  await expect(table.locator("tbody tr").first()).toContainText("Critical");
});

test("review summary is fully deterministic and lists every at-risk district", async ({ page }) => {
  await page.goto("/review?month=2025-09");
  await expect(page.getByTestId("review-overview")).toContainText("2,119 of 2,300 schools");
  for (let i = 1; i <= 9; i++) await expect(page.getByRole("heading", { name: new RegExp(`^${i} ·`) })).toBeVisible();
  await expect(page.getByTestId("review-districts-count")).toContainText("of 17 districts");
  await page.getByTestId("review-districts-toggle").click();
  await expect(page.getByTestId("review-districts-count")).toContainText("All 17 districts");
  await expect(page.getByTestId("review-blocks-count")).toContainText("of 44 Critical blocks");
  // Copy, JSON, actions CSV, print
  await page.getByRole("button", { name: "Copy summary" }).click();
  const md = await page.evaluate(() => navigator.clipboard.readText());
  expect(md).toContain("## 5. Critical / at-risk districts (17");
  expect(md.match(/^- District .* — (Critical|At Risk) \(P[12]\)/gm)?.length).toBe(17);
  const json = await download(page, () => page.getByRole("button", { name: "Export JSON" }).click());
  expect(JSON.parse(json.text).sections.criticalDistricts.length).toBe(17);
  const actions = await download(page, () => page.getByRole("button", { name: "Export actions CSV" }).click());
  expect(actions.text.split("\n")[0]).toBe("id,title,target,supporting_metric,priority,proposed_owner,proposed_due_date,proposed_status");
  await stubPrint(page);
  await page.getByRole("button", { name: "Print" }).first().click();
  expect(await printed(page)).toBe(1);
  // Narrative with "Use AI" still checked → deterministic fallback
  await page.getByTestId("generate-review").click();
  await expect(page.getByTestId("report-mode")).toContainText("Deterministic narrative · no LLM");
  await expect(page.getByLabel("Report narrative")).toContainText("17 district(s) At Risk or Critical");
});

test("grant finance for all three grants", async ({ page }) => {
  const expected: Record<string, [string, string, string]> = {
    GRANT_AA_2025: ["425", "341", "80.2%"],
    GRANT_BB_2025: ["359", "291", "81.1%"],
    GRANT_CC_2025: ["316", "251", "79.4%"],
  };
  for (const [g, [approved, cum, rate]] of Object.entries(expected)) {
    await page.goto(`/grants?grant=${g}&month=2025-09`);
    await expect(page.getByTestId("fin-approved-value")).toHaveText(approved);
    await expect(page.getByTestId("fin-cumulative-value")).toHaveText(cum);
    await expect(page.getByTestId("fin-rate-value")).toHaveText(rate);
    await expect(page.getByTestId("budget-lines").locator("tbody tr")).toHaveCount(5);
  }
});

test("grant reports generate through deterministic fallback for every grant-month, with exports", async ({ page, request }) => {
  for (const g of ["GRANT_AA_2025", "GRANT_BB_2025", "GRANT_CC_2025"])
    for (const m of ["2025-07", "2025-08", "2025-09"]) {
      const r = await (await request.post("/api/grants/report", { data: { grantId: g, month: m, useAI: true } })).json();
      expect(r.meta.mode, `${g} ${m}`).toBe("deterministic");
      expect(r.meta.validation.passed, `${g} ${m}`).toBe(true);
      expect(r.sections.length).toBe(10);
      for (const s of r.sections) for (const p of s.paragraphs) expect(p.factIds.length, `${g} ${m} ${s.key}`).toBeGreaterThan(0);
    }
  await page.goto("/grants?grant=GRANT_AA_2025&month=2025-09");
  await page.getByTestId("generate-grant-report").click();
  await expect(page.getByTestId("report-mode")).toContainText("Deterministic narrative · no LLM");
  await expect(page.getByTestId("fact-table")).toContainText("Q1");
  await page.getByTestId("copy-report").click();
  const md = await page.evaluate(() => navigator.clipboard.readText());
  expect(md).toContain("# Learning Support Grant AA");
  expect(md).toContain("Verified computed facts");
  const mdFile = await download(page, () => page.getByRole("button", { name: "Markdown" }).click());
  expect(mdFile.name).toBe("GRANT_AA_2025_2025-09_report.md");
  expect(mdFile.text).toContain("Synthetic assessment asset");
  const jsonFile = await download(page, () => page.getByRole("button", { name: "JSON" }).click());
  expect(JSON.parse(jsonFile.text).meta.mode).toBe("deterministic");
  await stubPrint(page);
  await page.getByRole("button", { name: "Print / PDF" }).click();
  expect(await printed(page)).toBe(1);
});

test("evidence assets stay accessible and labelled", async ({ page, request }) => {
  const list = await (await request.get("/api/data-quality")).json();
  expect(list.grants.counts.evidenceAssets).toBe(9);
  let seen = 0;
  for (const g of ["GRANT_AA_2025", "GRANT_BB_2025", "GRANT_CC_2025"])
    for (const m of ["2025-08", "2025-09"]) {
      const b = (await (await request.get(`/api/grants?grant=${g}&month=${m}`)).json()).bundle;
      for (const e of b.evidence.thisMonth) {
        const res = await request.get(e.publicUrl);
        expect(res.status(), e.publicUrl).toBe(200);
        expect(res.headers()["content-type"]).toMatch(/image\//);
        seen++;
      }
    }
  expect(seen).toBe(9);
  await page.goto("/grants?grant=GRANT_CC_2025&month=2025-09");
  const cards = page.getByTestId("evidence-card");
  await expect(cards.first()).toBeVisible();
  const n = await cards.count();
  await expect(page.getByTestId("synthetic-label")).toHaveCount(n);
  for (let i = 0; i < n; i++) {
    const img = cards.nth(i).locator("img");
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  }
});

test("assistant answers from data with the AI toggle on", async ({ page }) => {
  await page.goto("/assistant");
  await page.getByLabel(/Let the AI provider rephrase/).check();
  await page.getByTestId("assistant-input").fill("Summarize September program performance");
  await page.getByTestId("assistant-send").click();
  const a = page.getByTestId("assistant-answer").last();
  await expect(a).toContainText("Retrieved from structured data · no LLM");
  await expect(a).toContainText("92.1%");
});

test("data page validator works offline", async ({ page }) => {
  await page.goto("/data");
  await expect(page.getByTestId("quality-checks")).toContainText("enrollment");
  await page.getByTestId("validator-file").setInputFiles("data/raw/pbl/PBL_School_Response_Data_July_2025.csv");
  await page.getByTestId("validator-run").click();
  await expect(page.getByTestId("validator-result")).toContainText("2,300");
});
