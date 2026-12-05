import { expect, test } from "@playwright/test";

// Expected values come from the supplied synthetic CSVs (verified independently in unit tests).

test("executive overview shows computed September KPIs", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("kpi-total-schools-value")).toHaveText("2,300");
  await expect(page.getByTestId("kpi-participating-value")).toHaveText("2,119");
  await expect(page.getByTestId("kpi-participation-value")).toHaveText("92.1%");
  await expect(page.getByTestId("kpi-attendance-value")).toHaveText("60.6%");
  await expect(page.getByText("Synthetic data").first()).toBeVisible();
});

test("program filter changes KPIs and drills district → blocks", async ({ page }) => {
  await page.goto("/program");
  await expect(page.getByTestId("kpi-participation-value")).toHaveText("92.1%");
  await page.getByTestId("filter-month").selectOption("2025-07");
  await expect(page).toHaveURL(/month=2025-07/);
  await expect(page.getByTestId("kpi-participating-value")).toHaveText("1,687");
  await page.getByTestId("filter-month").selectOption("2025-09");
  await page.getByTestId("filter-district").selectOption("District AA");
  await expect(page).toHaveURL(/district=District\+AA/);
  await expect(page.getByTestId("kpi-total-schools-value")).toHaveText("20");
  await expect(page.getByRole("tab", { name: /Blocks/ })).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("filter-reset").click();
  await expect(page.getByTestId("kpi-total-schools-value")).toHaveText("2,300");
});

test("grant report generates deterministically with synthetic media labels", async ({ page }) => {
  await page.goto("/grants?grant=GRANT_AA_2025&month=2025-09");
  await expect(page.getByTestId("grant-name")).toHaveText("Learning Support Grant AA");
  await expect(page.getByTestId("fin-approved-value")).toHaveText("425");
  const labels = page.getByTestId("synthetic-label");
  await expect(labels.first()).toHaveText("Synthetic assessment asset — not a real field photograph or media publication.");
  await page.getByTestId("generate-grant-report").click();
  await expect(page.getByTestId("report-mode")).toContainText("Deterministic");
  await expect(page.getByTestId("fact-table")).toContainText("R5");
  await expect(page.getByLabel("Report narrative")).toContainText("84.3%");
});

test("review center builds summary and narrative", async ({ page }) => {
  await page.goto("/review?month=2025-09");
  await expect(page.getByTestId("review-overview")).toContainText("2,119 of 2,300 schools");
  await expect(page.getByTestId("actions-table")).toContainText("Proposed");
  await page.getByTestId("generate-review").click();
  await expect(page.getByTestId("report-mode")).toBeVisible();
});

test("assistant answers from data and declines out-of-scope questions", async ({ page }) => {
  await page.goto("/assistant");
  await page.getByTestId("assistant-input").fill("Which blocks require immediate attention?");
  await page.getByTestId("assistant-send").click();
  await expect(page.getByTestId("assistant-answer").last()).toContainText("Blocks requiring immediate attention");
  await page.getByTestId("assistant-input").fill("What is the gender gap?");
  await page.getByTestId("assistant-send").click();
  await expect(page.getByTestId("assistant-answer").last()).toContainText("Not answerable from the dataset");
});

test("AI status endpoint never exposes keys", async ({ request }) => {
  const res = await request.get("/api/ai/status");
  expect(res.ok()).toBeTruthy();
  const body = JSON.stringify(await res.json());
  expect(body).not.toMatch(/sk-ant|AIza/);
});

// ---- Audit regressions (expected values from an independent Python recomputation of the raw CSVs) ----

test("combined district + grade + subject filters rescope KPIs and school rows", async ({ page }) => {
  await page.goto("/program?district=District+AA");
  await expect(page.getByTestId("kpi-attendance-value")).toHaveText("30.1%");
  await expect(page.getByTestId("outlier-notice")).toContainText("SYN-302-AALP");
  await page.getByTestId("filter-grade").selectOption("7");
  await page.getByTestId("filter-subject").selectOption("math");
  await expect(page).toHaveURL(/(?=.*district=District\+AA)(?=.*grade=7)(?=.*subject=math)/);
  await expect(page.getByTestId("kpi-enrollment-value")).toHaveText("1,266");
  await expect(page.getByTestId("kpi-attendance-total-value")).toHaveText("764");
  await expect(page.getByTestId("kpi-attendance-value")).toHaveText("60.3%");
  await expect(page.getByTestId("kpi-participation-value")).toHaveText("95.0%"); // school-level, unchanged by grade/subject
  await expect(page.getByTestId("outlier-notice")).toHaveCount(0); // the outlier is in Class 6
  await page.getByRole("tab", { name: /Schools/ }).click();
  await expect(page.getByRole("row", { name: /SYN-290-AALD/ })).toContainText("72.2%");
});

test("a shared link with only ?block= shows and can clear its district", async ({ page }) => {
  await page.goto("/program?block=District+AA+-+Block+001");
  await expect(page.getByTestId("filter-district")).toHaveValue("District AA");
  await expect(page.getByTestId("filter-block")).toHaveValue("District AA - Block 001");
  await expect(page.getByTestId("filter-block")).toBeEnabled();
  await page.getByTestId("filter-reset").click();
  await expect(page.getByTestId("kpi-total-schools-value")).toHaveText("2,300");
});

test("a failed refetch shows an error instead of the previous scope's data", async ({ page }) => {
  await page.goto("/review?month=2025-09");
  await expect(page.getByTestId("review-overview")).toContainText("September 2025");
  await page.route("**/api/review?*", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Simulated failure" }) }));
  await page.getByTestId("filter-month").selectOption("2025-08");
  await expect(page.getByRole("alert").filter({ hasText: "Simulated failure" })).toBeVisible();
  await expect(page.getByTestId("review-overview")).toHaveCount(0);
  await expect(page).toHaveURL(/month=2025-08/);
  await page.unroute("**/api/review?*");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByTestId("review-overview")).toContainText("August 2025");
});

test("upload validator rejects oversized and non-multipart requests", async ({ request }) => {
  const big = await request.post("/api/ingest/validate", { multipart: { file: { name: "big.csv", mimeType: "text/csv", buffer: Buffer.alloc(6 * 1024 * 1024, 97) } } });
  expect(big.status()).toBe(413);
  const json = await request.post("/api/ingest/validate", { data: { a: 1 } });
  expect(json.status()).toBe(415);
});
