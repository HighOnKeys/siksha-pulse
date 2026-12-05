# SikshaPulse — PBL Program Intelligence & Grant Reporting

**Live demo:** https://siksha-pulse.vercel.app (runs in deterministic mode; no AI key is configured)

> **All data in this project is synthetic.** It was supplied as part of a Mantra4Change hiring assessment. District, block and school names are coded labels (“District AA”, “Block 012”), and donors, budget “units”, draft report text and evidence images are all synthetic. Nothing here represents real geography, schools, students, donors or programs. The app says this in its header badge, sidebar, page notices, on every evidence asset and in every generated report.

![Executive overview](docs/screenshots/overview.png)

---

## 1. Project overview

SikshaPulse is a Next.js web app for a Project-Based Learning (PBL) program. It turns three monthly school-response CSVs and three grant CSVs into:

- **Program intelligence.** Program KPIs, trends, and drill-downs from district to block to school, plus grade and subject breakdowns.
- **A deterministic risk and gap engine.** It explains *why* each geography is classified as it is.
- **A monthly review pack.** A nine-section summary with proposed actions.
- **Grant reports grounded in source data.** Finance, recomputed outcomes, milestones and evidence. Every sentence cites a verified fact.
- **A program assistant.** It answers questions only from retrieved, computed facts.

The app works fully **without an AI key**. If an Anthropic or Gemini key is configured, an LLM writes the narratives. Every LLM output is checked against the fact set. If a check fails, the deterministic version is used.

## 2. Problem statement

Program teams collect monthly school-level PBL data: whether a project was conducted, whether evidence was submitted, enrollment, and attendance for each grade and subject. They also have to report to donors. Today this involves:

- Manual spreadsheet roll-ups, where it is easy to average percentages incorrectly.
- Inconsistent risk calls.
- Slow review preparation.
- Grant narratives that can drift from the underlying numbers.

SikshaPulse makes each step traceable: **raw rows → verified calculations → risk & gaps → priorities → review**, and **finance + outcomes → milestones → evidence → grounded report**.

## 3. Features

| Module | Route | What it does |
|---|---|---|
| Executive Overview | `/` | <ul><li>7 KPIs, each with month-over-month change. Rates show change in **pp** and, separately, the relative % change.</li><li>3-month trend, district comparison chart, district and block status distribution.</li><li>Best and worst districts (ignoring districts with fewer than 10 schools).</li><li>Priority areas and rule-based insights.</li><li>Month selector.</li></ul> |
| Program Intelligence | `/program` | <ul><li>Filters for month, district, block, grade and subject, kept in the URL so views can be shared.</li><li>Breadcrumb drill-down: district → blocks → schools. Selecting a district or block switches tabs automatically.</li><li>Sortable, searchable, paginated tables with CSV export.</li><li>Grade and subject breakdowns, trend for the current scope, and a risk panel.</li></ul> |
| Risk & Gap Engine | `/risk` | <ul><li>Threshold table (from the central config).</li><li>Per-indicator gaps with explanations.</li><li>Priority ranking (P1–P4) by district or block, with a status filter.</li><li>Biggest movers and a follow-up playbook.</li></ul> |
| Review Center | `/review` | <ul><li>Nine-section review: overview, achievements, changes, gaps, critical districts, critical blocks, priority indicators, discussion points and actions.</li><li>Actions carry an owner, due date and status that are **labelled as proposed**.</li><li>Copy, JSON and CSV export, and print.</li><li>Narrative generation that uses AI if configured.</li></ul> |
| Grant Reporting | `/grants` | <ul><li>Grant profile; finance KPIs, chart and budget-line table with consistency flags.</li><li>Performance reconciliation: supplied figures vs. recomputed figures.</li><li>Milestones; evidence gallery with the synthetic-media label on every asset.</li><li>Report generation: narrative, evidence and source-fact panel shown separately, with clickable citations.</li><li>Copy, Markdown, JSON and Print/PDF.</li></ul> |
| Program Assistant | `/assistant` | <ul><li>Chat over the structured data: 7 suggested questions plus free text.</li><li>Answers show their source facts and link to the relevant page.</li><li>Questions outside the data (gender, test scores, and similar) are explicitly declined.</li></ul> |
| Data & Methodology | `/data` | <ul><li>Import validation report and 10 consistency checks.</li><li>Metric definitions and risk rules.</li><li>Grant reconciliation findings.</li><li>Dry-run validator for uploading a new monthly CSV.</li></ul> |

Across the app:

- A header shows the AI status (`AI off · deterministic` or the active provider).
- Loading, empty and error states are handled.
- Layout is responsive: there is a mobile sheet nav and no horizontal overflow at 375 px.
- Every status is shown with an icon and a label, never colour alone.
- Print CSS is included.

## 4. Screenshots

All screenshots are in `docs/screenshots/` and were taken from the running app at 1440×900.

| | |
|---|---|
| ![Program drill-down](docs/screenshots/program-drilldown.png) Program drill-down (District AA) | ![Risk engine](docs/screenshots/risk.png) Risk & gap engine |
| ![Review center](docs/screenshots/review.png) Review Center | ![Grants](docs/screenshots/grants.png) Grant reporting |
| ![Grant report](docs/screenshots/grant-report.png) Generated report + source panel | ![Assistant](docs/screenshots/assistant.png) Program assistant |
| ![Data quality](docs/screenshots/data-quality.png) Data & methodology | |

## 5. Technology stack

- **Framework:** Next.js 16.5 (App Router, Cache Components), React 19, TypeScript (strict).
- **UI:** Tailwind CSS v4, shadcn/ui (on Base UI), Lucide icons, Sonner toasts.
- **Charts:** Recharts 3.
- **Data:** PapaParse for CSV parsing and Zod for row and request validation. A static JSON seed is generated at build time; there is no database.
- **AI:** `@anthropic-ai/sdk`, with structured output via `messages.parse` and a Zod output format. Gemini is supported through its REST API. Both sit behind a provider-independent interface.
- **Testing:** Vitest (unit tests) and Playwright (end-to-end tests).
- **Hosting:** Vercel-compatible, with no native dependencies and no local file paths at runtime.

**Why a static seed rather than SQLite:** the dataset is small (6,900 school-month rows) and read-only. A compact JSON seed (about 1.4 MB) avoids native modules on Vercel and cold-start database setup, and keeps each request deterministic. The service layer is the only thing that touches the dataset, so swapping in a database later is a local change.

## 6. Architecture diagram

```
 data/raw/pbl/*.csv ─┐                ┌──────────── scripts/seed.ts (prebuild / predev) ───────────┐
 data/raw/grants/*.csv┘──────────────▶│ ingest.ts / grants-ingest.ts: header check, Zod row schemas, │
                                      │ reject-don't-zero-fill, duplicates, 10 consistency checks   │
                                      └──────────────────────────────┬─────────────────────────────┘
                                                                     ▼
                                                      src/data/seed.json (compact tuples)
                                                                     │  store.ts (server-only, cached)
                     ┌───────────────────────────────────────────────┼──────────────────────────────┐
                     ▼                                               ▼                              ▼
         metrics/aggregate.ts + metrics/risk.ts          grants/compute.ts                assistant/router.ts
         (weighted ratios, pp changes, worst-indicator   (finance once-per-line,          (intent → retrieval
          status, gap score, ranking)                     reconciliation, evidence)        from services)
                     └──────────────► services/program.ts ◀──────────┘                              │
                                            │                                                       │
                                ai/facts.ts (fact IDs + deterministic draft)                        │
                                            │                                                       │
                     ai/narrative.ts: provider? ─ no ──▶ deterministic narrative                    │
                                            │ yes                                                   │
                       LLM (Anthropic | Gemini) → Zod → guardrails → retry once → fallback          │
                                            ▼                                                       ▼
            Route handlers  /api/program · /api/review · /api/review/narrative · /api/grants · /api/grants/report
                            /api/assistant · /api/ai/status · /api/data-quality · /api/ingest/validate
                                            ▼
             Client views (React, URL-state filters, Recharts) — Overview · Program · Risk · Review · Grants · Assistant · Data
```

## 7. Folder structure

```
data/raw/pbl/             3 monthly PBL CSVs (synthetic, as supplied)
data/raw/grants/          grant profile/finance, performance/report material, evidence index CSVs
public/evidence/images/   9 synthetic evidence images (served at /evidence/images/*)
scripts/seed.ts           CSV → validated seed.json (+ prints validation summary)
src/app/                  pages (/, /program, /risk, /review, /grants, /assistant, /data) and api/* route handlers
src/components/kit/       KPI card, status badge, data table (sort/search/paginate/CSV), filter bar, states
src/components/charts/    Recharts wrappers (trend, geo bars, status distribution, finance)
src/components/views/     one client view per page
src/components/report/    ReportView (narrative + evidence + fact panel, export/print)
src/lib/config/risk.ts    the ONLY place thresholds, priorities and follow-ups live
src/lib/data/             column contracts, ingestion, codec, cached store
src/lib/metrics/          aggregation and risk engine (pure functions)
src/lib/grants/           finance, performance recomputation, reconciliation, evidence linking
src/lib/services/         program view, review summary, recommended actions, HTTP helpers
src/lib/ai/               fact builders, prompts, guardrails, providers, narrative pipeline
src/lib/assistant/        intent router and retrieval answers
tests/unit/               Vitest (131 tests)      tests/e2e/   Playwright (21 tests)
docs/screenshots/         README images
```

## 8. Data sources

| File | Rows | Notes |
|---|---|---|
| `PBL_School_Response_Data_{July,August,September}_2025.csv` | 2,300 each (6,900) | <ul><li>23 columns, no missing values, no duplicates.</li><li>2,300 schools, 38 districts, 395 blocks, the same schools every month.</li></ul> |
| `01_Grant_Profile_and_Finance.csv` | 45 | <ul><li>3 grants × 5 budget lines × 3 months.</li><li>`approved_budget_units` repeats every month for each line.</li></ul> |
| `02_Grant_Performance_and_Report_Material.csv` | 9 | <ul><li>Grant × month: sampled outcomes, milestones (`Name: Status (Owner) \| …`) and draft text.</li></ul> |
| `03_Evidence_and_Media_Index.csv` | 9 | <ul><li>Linked by `grant_id` and `reporting_month`.</li><li>`District Group` means a grant-level asset.</li><li>Files live under `public/evidence/`.</li></ul> |

**Audit findings.** All of these are surfaced on `/data`.

1. The supplied derived fields reproduce exactly from raw data: total enrollment, total attendance, attendance rate = attendance ÷ (2 × enrollment), and school risk status.
2. Evidence is “Yes” only when PBL was conducted, and schools that did not conduct PBL report zero attendance.
3. **2,560 PBL-conducting rows report non-zero attendance for grades or subjects they did not declare.** Attendance is used as reported, and declarations are treated as coverage information only. This check is shown as *flagged*.
4. **Finance problems:**
   - In some rows the cumulative chain (`previous cumulative + monthly = cumulative`) is off by ±1.
   - 39 supplied line-level utilization rates do not equal cumulative ÷ approved.
   - SikshaPulse uses the supplied cumulative values, recomputes the rates, and lists every discrepancy.
5. **Grant performance** reproduces exactly from the raw PBL rows of each grant's covered districts, with one exception: the supplied `evidence_submission_rate` divides by **all sampled schools**, not by PBL-conducting schools. For Grant AA in September that is 521 ÷ 661 = 78.8%, versus 521 ÷ 618 = 84.3%. Reports use the assignment's definition and state the difference explicitly (fact S6).
6. **Four schools report an implausible class enrollment**, about 100× the program median for that class (medians are 44–49). The values are the same in all three months:

   | School | District | Class | Enrollment |
   |---|---|---|---|
   | SYN-1266-ABWR | District D | 6 | 4,626 |
   | SYN-2219-ADHI | District M | 7 | 4,136 |
   | SYN-1417-ACCM | District S | 8 | 4,410 |
   | SYN-302-AALP | District AA | 6 | 4,530 |

   The values reconcile with the supplied derived totals, so they are **kept as reported**. The app flags any class enrollment above 20× the median, set by `ENROLLMENT_OUTLIER_FACTOR` in the risk config. The flag appears:
   - as a data-quality check;
   - with ⚑ markers in district, block and school tables;
   - in a notice and an insight that show the attendance rate with and without the flagged school;
   - in grant reports, as fact Q1.

   This matters for decisions:
   - **District AA** is Critical at 30.1% attendance only because of SYN-302-AALP. Without that school it is 59.1%, which is At Risk.
   - **Grant AA**, which covers District S, is At Risk at 59.5%. Without SYN-1417-ACCM it is Behind at 61.7%.

## 9. Data model

`src/lib/types.ts` defines the domain model:

- **`SchoolRecord`**: one school in one month, including:
  - `conducted` and `evidence`
  - declared grades and subjects
  - enrollment for each grade, and attendance for each grade × subject
  - the `supplied` derived fields, kept for reconciliation
  - `declarationMismatch`
  - `source {file,row}`
- **`ProgramFilters`** / `Scope`: filters for month, district, block, grade and subject.
- **`ProgramMetrics`**: each rate is a `RateMetric {value, numerator, denominator}`, where `value` is null when the denominator is 0.
- **`RiskAssessment`**: an `IndicatorAssessment` per indicator (status, gap to target, explanation, follow-up), plus the overall status, priority, gap score and small-sample flag.
- **`MonthlyComparison`**: one `MetricChange` per metric, holding absolute change (pp for rates) and relative change.
- **Grant types:**
  - `GrantProfile`, `GrantFinance` (with `GrantBudgetLine[]` and `warnings`), `GrantPerformance` (with `GrantMilestone[]`), `EvidenceAsset`
  - `ReconciliationRow` (supplied vs. recomputed)
- **Report types:**
  - `ReportSourceFact {id, label, value, display, source, calculation}`
  - `GeneratedReport {sections[{paragraphs[{text, factIds}]}], facts, evidence, meta}`

## 10. Metric definitions

All rates are **ratios of sums** (weighted), never averages of school-level percentages. A zero denominator gives `null`, which is displayed as “—”, never 0%.

| Metric | Numerator | Denominator |
|---|---|---|
| Participation rate | schools with “PBL conducted = Yes” | all responding schools in scope |
| Evidence submission rate | schools that conducted PBL **and** submitted evidence | schools that conducted PBL |
| Attendance rate | Σ average session attendance for the grades × subjects in scope | Σ enrollment of the grades in scope × number of subjects in scope |
| Month-over-month change (rates) | current − previous, in **percentage points** | — (the relative % change is shown separately) |

September 2025, all districts:

- 2,119 / 2,300 schools participated (92.1%).
- 1,734 / 2,119 submitted evidence (81.8%).
- Attendance was 4,87,336 / (2 × 4,02,142) = 60.6%.

These values are asserted in the unit and e2e tests.

## 11. Risk classification rules

The rules are defined in `src/lib/config/risk.ts`. Lower bounds are inclusive.

| Status | Value | Priority |
|---|---|---|
| On Track | ≥ 75% | P4 |
| Behind | 60% to < 75% | P3 |
| At Risk | 35% to < 60% | P2 |
| Critical | < 35% | P1 |

- Boundary tests: 75 → On Track, 74.99 → Behind, 60 → Behind, 59.99 → At Risk, 35 → At Risk, 34.99 → Critical.
- A geography's **overall status is its worst indicator**.
- The **gap score** is the sum of percentage points below 75% across the indicators.
- **Ranking** orders by priority, then gap score, then school count.
- Geographies with fewer than 10 schools are flagged as a **small sample**.
- An indicator with no data gets “No Data”, not a status.

September results: districts are 3 Critical, 14 At Risk and 21 Behind. Blocks are 44 Critical, 122 At Risk, 190 Behind and 39 On Track.

## 12. Finance aggregation logic

- **Approved budget per grant** = Σ `approved_budget_units` over the **distinct budget lines, taken once**. The value repeats every month, so summing it across months would triple it. This gives AA = 425, BB = 359 and CC = 316 units.
- **Monthly utilized** = Σ the month's `monthly_utilized_units`.
- **Cumulative utilized** = Σ the month's `cumulative_utilized_units`, using the supplied values.
- **Utilization rate** = cumulative ÷ approved, recomputed for the grant and for each line. Supplied rates that differ by more than 0.05 pp are flagged.
- **Chain check:** for each line, previous cumulative + monthly is compared with cumulative. Mismatches are flagged with the expected value.
- **Units:** budgets are the package's abstract *units*, not currency, and are labelled that way everywhere.

## 13. Attendance calculation assumptions

1. Each attendance column is the **average attendance across that class-subject's PBL sessions in the month**. A student can count in both the Science and Math sessions, which is why the denominator is enrollment × number of subjects (“seat-sessions”). Without filters this equals the supplied `attendance_rate = total ÷ (2 × enrollment)`.
2. The **enrollment denominator includes schools that did not conduct PBL**, matching the supplied derived field. The alternative “among conducting schools” rate is shown in the KPI tooltip.
3. **Grade and subject filters rescope attendance and enrollment only.** Participation and evidence are recorded per school, not per grade or subject, so they stay school-level, and the UI says so whenever those filters are active.
4. **Undeclared attendance is kept.** 2,560 rows have this mismatch, and it is flagged rather than silently dropped.
6. **Grade and subject filters also apply to the school table and to each school's attendance band.** A Class 7 Math filter shows each school's Class 7 enrollment, its Math attendance and the matching band. Without filters, the band equals the supplied `risk_status`. A school with no enrollment in scope is shown as "No Data", not Critical.
7. **Enrollment outliers are flagged, not removed** (see §8, finding 6).
5. Rows with missing required values are **rejected, never zero-filled**. The supplied files have none.

## 14. AI architecture

```
facts (ai/facts.ts)  →  prompt (system rules + JSON facts + section plan)  →  provider.generate()
   →  Zod schema (sections[{key, paragraphs[{text, factIds[]}]}])  →  guardrails  →  pass? render
                                                                         └─ fail → retry once with the issues → fail → deterministic
```

- **`AIProvider` interface** (`src/lib/ai/provider.ts`):
  - **Anthropic:** `messages.parse` with `output_config.format = zodOutputFormat(...)`, default model `claude-opus-5-5`, low effort, and a timeout. It checks `stop_reason` for refusal and max-tokens.
  - **Gemini:** REST with JSON response mode; the key is sent as a header.
- **Selection:** `AI_PROVIDER=auto|anthropic|gemini|none`.
- **Fact sets:**
  - **Grant reports:** about 35 facts — thresholds, profile, finance totals and lines, recomputed performance, risk status, month-over-month change, milestones, evidence.
  - **Reviews:** overview, changes, district and block facts, actions.
- **Keys stay on the server.** They are read only in server-only modules. `/api/ai/status` returns only the provider name, model and reason.
- **Assistant:** routing is deterministic (intent classification, then retrieval through the services). When AI is enabled, the LLM may only *rephrase* the retrieved statements, under the same guardrails.

## 15. Hallucination prevention

Implemented in `src/lib/ai/guardrails.ts`. Every LLM narrative must pass all of these checks:

1. **Structure.** The output must be valid against the schema, and each expected section key must appear exactly once. Headings are never taken from the model; the planned headings are used.
2. **Citations.** Every paragraph must cite at least one fact, and every cited ID must exist.
3. **Numbers are checked against the paragraph's own citations.** Each number must appear in one of the facts that paragraph cites, at the precision it is written. For example, 93.5 may be written as "94%", but 0.935 may not be written as "0.9". In addition:
   - Units must match: a count shown as "96 units" cannot be written as "96%".
   - Signs and direction words must agree with the fact: a +6.9 pp change cannot be described as "fell".
   - Only exact, known identifiers are exempt from the number check: real grant IDs, dates found in the facts, Classes 6–8, P1–P4 and fact IDs. Text in brackets is checked too.
4. **No unsupported words.** Number words ("three hundred"), multiplicative claims ("doubled", "twice", "halved") and superlatives ("highest", "record", "ever") are rejected unless a cited fact uses the same word.
5. **Entities.** Every district, donor, block, school name, school code, ID and date mentioned must occur in the fact set. District matching is case-insensitive and handles plurals and lists ("Districts B and C", "Q district"). A district-scoped review may mention only districts that appear in its own facts.
6. **No causal claims.** Rejected phrases include "because", "due to", "owing to", "led to", "contributed to", "boosted", "helped", "driven by" and "therefore". The data is observational.
7. **No media-reality claims.** Rejected phrases include "real photographs", "news coverage", "featured in the press" and named newspapers. Only the exact synthetic-asset disclaimers are exempt, not any nearby "not".
8. **No markup or links**, so text copied or exported as Markdown can never become a live link or HTML. The Markdown export also escapes control characters.

Text inside facts, such as finance notes and milestone names, is passed to the model as data. The system prompt says it is never an instruction.

**Known residual risk:** the noun after a number is not checked. "661 districts" passes when the cited fact says "661" school records. Citations and the source panel let a reviewer catch this.

Every deterministic narrative is run through the same validator in the test suite: all 9 grant-months and 117 review scopes.

The UI keeps the **narrative, the evidence list and the source-fact panel separate**, and every citation chip highlights its fact.

## 16. Deterministic fallback

Every fact builder also produces a **deterministic narrative**: templated sentences built directly from the same facts, with citations. It is used when:

- no key is configured,
- AI is disabled with `AI_PROVIDER=none` or the “Use AI” checkbox is cleared,
- the provider errors or times out, or
- the LLM output fails validation twice.

Auth, permission, 4xx and decline errors are not retried. Both attempts share one time budget, `AI_TIMEOUT_MS` (default 25 s), enforced by an abort signal plus a hard deadline, so a hanging provider still falls back. The SDK does no retries of its own, and the AI routes set `maxDuration = 60`. Raw provider error text is logged on the server and never sent to the browser. The report shows a badge (`Deterministic narrative · no LLM`), and if an LLM draft was rejected, the reason is shown in an amber notice. The rest of the app (metrics, risk, review summary, actions, assistant) never needs AI.

## 17. Environment variables

See `.env.example`. **None are required.**

| Variable | Default | Purpose |
|---|---|---|
| `AI_PROVIDER` | `auto` | `auto`, `anthropic`, `gemini` or `none` |
| `ANTHROPIC_API_KEY` | — | Enables Anthropic (server-side only) |
| `ANTHROPIC_MODEL` | `claude-opus-5-5` | Anthropic model ID |
| `GEMINI_API_KEY` | — | Enables Gemini |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini model ID |
| `AI_TIMEOUT_MS` | `25000` | Total LLM time budget per narrative, covering both attempts |

## 18. Local setup

Requires Node.js 20.9 or later (developed and tested with Node 26) and npm.

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:3000. `predev` regenerates the seed from `data/raw` in under a second. To enable AI, run `cp .env.example .env.local`, add a key, and restart.

## 19. CSV import instructions

1. Validate a new monthly file first, without storing anything:
   - in the app: **Data & Methodology → Validate a new monthly file**, or
   - with `POST /api/ingest/validate`: multipart field `file`, `.csv` only, 5 MB maximum.
2. The file must have the exact 23 PBL column headers listed in `src/lib/data/columns.ts`. The month comes from the `Month` column.
3. To import, copy the file into `data/raw/pbl/` and run `npm run seed`. This also runs automatically before `dev` and `build`. The seed script prints the validation summary and every flagged check.
4. Grant files go in `data/raw/grants/` with the same names. Evidence files go under `public/evidence/`, at the path given by the index's `relative_path`. Paths containing `..` or unsafe characters are rejected.

## 20. Testing

```bash
npm test
```

```bash
npm run test:e2e
```

```bash
npm run typecheck && npm run lint
```

- **Unit tests (Vitest, 131 tests in 8 files):**
  - ingestion (header and row validation, rejecting missing values, duplicates, BOM)
  - metrics (weighted rates, zero denominators, scope, pp vs. relative change)
  - risk boundaries (all six boundary values), worst-indicator status, ranking
  - grants (budget counted once = 425/359/316, chain and rate warnings, reconciliation, evidence linking)
  - AI guardrails (invented numbers, unknown fact IDs, unknown districts, causal language, media claims, retry then fallback using a mock provider)
  - assistant routing and declining out-of-scope questions
  - `audit-regressions.test.ts`: one test for each defect found in the independent audit. It covers every guardrail bypass, scoped school rows, enrollment outliers, the hanging-provider deadline, CSV formula escaping and filter normalisation.
  - `deterministic-selfcheck.test.ts`: every deterministic grant and review narrative passes the guardrails.
- **End-to-end tests (Playwright, 21 tests, AI disabled):**
  - overview KPIs
  - program filter and drill-down
  - grant report generation with synthetic labels
  - review generation
  - assistant, including an out-of-scope question
  - AI status endpoint does not leak keys
  - combined district + grade + subject filters, checked against independently computed values (KPIs, school rows, outlier notice)
  - a `?block=`-only shared link
  - a failed refetch shows an error, not stale data
  - upload size and type limits
  - `ai-disabled.spec.ts` (11 tests): a full product walk-through with no AI credentials — KPIs for each month, single and combined filters, risk page, district/block drill-down, the review summary and its exports, finance for all three grants, deterministic reports for all 9 grant-months, every evidence image, every export button, the assistant and the CSV validator. Expected values come from an independent recomputation of the raw CSVs.
  - The first run needs `npx playwright install chromium`.
- **Independent cross-check:** during the audit, a separate Python script recomputed the metrics from the raw CSVs for 96 filter combinations. It covered KPIs, the previous-month comparison, the trend, the district and block tables and school rows, and matched the API exactly. The finance aggregation was checked the same way for all 9 grant-months.

## 21. Deployment

The app is Vercel-ready: there are no native modules and no runtime file-system access. The seed is bundled as JSON and evidence images are static assets.

1. Push to GitHub. Do not commit `.env*` files; `.gitignore` already excludes them.
2. In Vercel, choose **New Project**, import the repository, and keep the framework preset **Next.js**. The build command `npm run build` runs `prebuild → seed` automatically.
3. Optionally add `ANTHROPIC_API_KEY` (or `GEMINI_API_KEY`) under **Project → Settings → Environment Variables**. Without one, the deployment runs in deterministic mode.
4. Deploy, then check that `/api/ai/status` reports the expected mode.

For any other Node host, run `npm ci && npm run build && npm start`.

## 22. Limitations

- **Read-only data.** New months are added by re-seeding, not through a persistent upload. The upload endpoint is a dry-run validator.
- **No authentication, roles or audit log.**
- Recommended actions are **proposed only**. Owners, due dates and statuses are generated by the app and are not saved or editable.
- The assistant uses rule-based intent routing. Wording far from the supported intents gets a “not supported” answer with suggestions rather than a free-form answer.
- The LLM path was tested with a mock provider in unit tests. A live call to Anthropic or Gemini depends on a key, and **no live call was made during development**.
- Light theme only. Charts are not virtualized; this is fine for 395 blocks but not for tens of thousands.
- PDF export uses the browser's print dialog with print CSS, not a server-side PDF renderer.

## 23. Production-readiness considerations

- **Already in place:**
  - Zod validation on every request body and query parameter.
  - Upload `Content-Length` and content-type are checked before the body is read; path-traversal checks on evidence paths.
  - CSV exports neutralise spreadsheet formulas (`=`, `+`, `-`, `@`).
  - Errors are logged on the server, and the client receives safe messages.
  - Keys are server-only.
  - The AI status endpoint is evaluated per request, not frozen at build time.
  - The LLM has one overall deadline and a single retry, with raw provider errors kept server-side.
  - The deterministic fallback means AI outages never break a workflow.
- **For real deployments:**
  - a database (Postgres) with an import history
  - authentication and role-based access (district coordinators see their own district)
  - rate limiting on `/api/*/narrative` and `/api/assistant`
  - observability (structured logs, LLM token and cost metrics)
  - a cache for generated reports keyed by the hash of the fact set
  - privacy review before any real student data is loaded

## 24. Future improvements

- Persist actions, with owners, status changes and comments, and track their completion in the next month's review.
- Block and school trend sparklines; cohort view of consistently low-performing schools.
- Upload and import through the UI, with a diff against the previous month.
- Better assistant routing: LLM tool-calling over the same service functions, with the same fact guardrails.
- DOCX export of grant reports; dark mode; localisation (Hindi, Kannada).
