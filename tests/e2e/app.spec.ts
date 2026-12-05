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
