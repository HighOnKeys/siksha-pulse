# BUILD_PROGRESS

Last updated: 2026-12-05. All data is synthetic assessment data.

## Completed features (implemented and verified in the running app)

| Phase | Status | Verified by |
|---|---|---|
| 1. Inspect: data audit of all 6 CSVs + 9 images | Done | Seed script output; `/data` page; findings in README §8 |
| 2. Architect: types, formulas, service layer | Done | `src/lib/types.ts`, README §6, §9–§13 |
| 3. Core: ingestion, metrics, risk engine, grants | Done | 131 unit tests |
| 4. Product: 7 pages (Overview, Program, Risk, Review, Grants, Assistant, Data) | Done | Browser check of every page; 21 Playwright tests |
| 5. AI: facts → LLM → Zod → guardrails → retry → fallback | Done (tested with a mock provider) | `tests/unit/ai.test.ts` |
| 6. Test: lint, typecheck, unit, e2e, production build | Done | See below |
| 7. Refine: responsive layout, accessibility, print, empty and error states | Done | Mobile 375 px check (no overflow); status shown with icon and label |
| 8. Submission: README (24 sections), .env.example, .gitignore, screenshots | Done | This file |

### Acceptance checklist

- [x] All three monthly datasets imported: 6,900 rows, 0 rejected.
- [x] Grant datasets integrated: 3 grants, 45 finance rows, 9 performance rows, 9 evidence assets, 0 errors.
- [x] Filters work: month, district, block, grade, subject. State is kept in the URL. Covered by an e2e test.
- [x] KPI calculations correct. Asserted against the raw CSVs in unit tests and against the UI in e2e tests.
- [x] Attendance assumptions documented: README §13 and `/data`.
- [x] District and block rankings: `/risk` and the Program tables; ranking unit test.
- [x] Risk engine is independent of AI: pure functions, with the six boundary-value tests.
- [x] Monthly comparisons: change in pp plus relative %.
- [x] Review summary: 9 sections plus proposed actions.
- [x] Grant finance: approved budget counted once per line (425/359/316); chain and rate warnings.
- [x] Grant performance records: recomputed and reconciled with the supplied file.
- [x] Evidence assets displayed. All 9 load from `/evidence/images/`.
- [x] Synthetic media warning shown on every asset and in every report.
- [x] Grant report generation works deterministically. LLM path covered by mock-provider tests.
- [x] Report claims cite source fact IDs, with a source panel.
- [x] AI can be disabled (`AI_PROVIDER=none` or no key) without breaking anything.
- [x] Deterministic fallback works.
- [x] Essential tests pass: 131 unit and 21 e2e (10 audit + 11 AI-disabled).
- [x] Production build succeeds.
- [x] README complete.
- [x] No inert buttons. Every control has an action or is disabled.
- [x] No hardcoded or fake metrics. Every figure is computed from the CSVs.

## Tests executed (actual runs after the audit fixes, 2026-12-05)

```
npm run lint                     → 0 problems
npm run typecheck                → 0 errors (from a freshly generated seed)
npm test                         → 8 files, 131 tests passed   (was 99 before the audit)
npm run test:e2e                 → 21 passed                    (was 6; 11 added by the AI-disabled verification)
npx playwright test --repeat-each=5 → 50/50 passed (no flakiness)
Python oracle (independent)      → 96 filter combinations, 0 discrepancies; 9 grant-months finance, 0 discrepancies
npm run build                    → compiled; 19 routes; no errors or warnings
npx next start (smoke)           → all 7 pages + 3 APIs 200; deterministic report validated (36 facts)
```

## AI-disabled verification (2026-12-05)

No `.env` file; `ANTHROPIC_API_KEY` and `GEMINI_API_KEY` unset. Two production builds were run: `AI_PROVIDER=none` on :3100 and the default `auto` mode with no keys on :3101. Both report `/api/ai/status` → `enabled: false, provider: none`, and the header shows "AI off".

| Area | How it was verified | Result |
|---|---|---|
| Dashboard | e2e: all 7 KPIs for July, August and September against oracle values | Pass |
| Filters | e2e: single (grade, subject), combined (month + district + grade + subject; month + district + block), reset keeps the month. Oracle: 96 combinations via the API on both servers | Pass, 0/96 discrepancies |
| Metrics | Python oracle recomputed from the raw CSVs (KPIs, deltas, trend, district/block/school rows) | 0 discrepancies |
| Risk engine | Oracle 2: risk statuses, gap scores, priority ordering. e2e: thresholds shown, priority table at district and block level, CSV | Pass |
| District/block comparison | e2e: search, drill-down district → blocks → schools, CSV row counts (38 districts + header) | Pass |
| Monthly review | e2e: all 9 sections, full at-risk district list, Copy/JSON/actions CSV/Print, "Generate narrative" with "Use AI" ticked → "Deterministic narrative · no LLM" | Pass after fix below |
| Grant finance | e2e: approved / cumulative / rate for all 3 grants; oracle 2 grant performance | Pass |
| Grant reports | API: deterministic report for all 9 grant-months with `useAI: true` — 10 sections, guardrails passed, every paragraph cites a fact. e2e: UI generation, fact table, Copy, Markdown, JSON, Print/PDF | Pass |
| Evidence assets | All 9 assets return HTTP 200 with an image content type; every card's image decodes (`naturalWidth > 0`) and carries the synthetic label | Pass |
| Exports | Playwright download events for every CSV/JSON/Markdown button; clipboard read for Copy; stubbed `window.print` for Print | Pass |
| Assistant / data page | e2e: answer with the AI toggle on is "Retrieved from structured data · no LLM"; CSV validator upload | Pass |

Failure found and fixed:

| # | Area | Problem | Fix | Verification |
|---|---|---|---|---|
| 18 | Review summary | The "critical / at-risk districts" and "Critical blocks" lists were silently cut to 6 and 8 entries. In September 17 districts are At Risk or Critical and 44 blocks are Critical, so 11 districts and 36 blocks were dropped from the summary, its JSON export and the deterministic narrative without any indication. | The service returns the full ranked lists. The page shows the top entries with "Showing the N highest-priority of M" and a "Show all" toggle. The copied Markdown and JSON contain every entry. The narrative states the total (fact DN/BN) and names the top 8 / 6. | Oracle 2: 0 discrepancies. e2e asserts 17 districts in the toggle, Markdown and JSON. Guardrail self-check still passes. |

Suite: `tests/e2e/ai-disabled.spec.ts` (11 tests). Run it against a keyless server:

```
env -u ANTHROPIC_API_KEY -u GEMINI_API_KEY AI_PROVIDER=none npx next start -p 3100
E2E_PORT=3100 npx playwright test tests/e2e/ai-disabled.spec.ts   → 11 passed
E2E_PORT=3101 npx playwright test                                   → 21 passed (auto mode, no keys)
```

## Independent audit (2026-12-05)

Method:
- A separate Python oracle recomputed every metric from the raw CSVs and compared it with `/api/program`. It covered 96 combinations: every month × grade × subject, plus 60 random district/block/grade/subject combinations. For each it checked the KPIs, the previous-month figures and pp change, the trend, the district and block tables, and the school rows.
- A finance oracle checked all 9 grant-months.
- A read-only reviewer agent audited the AI guardrails, the fallback path, security and the client state. It proved its guardrail findings by running them.
- Every finding below was reproduced, fixed, covered by a regression test, and re-verified. Most tests are in `tests/unit/audit-regressions.test.ts`; the client-state fixes are covered in `tests/e2e/app.spec.ts`.

| # | Area | Defect found | Fix | Verified by |
|---|---|---|---|---|
| 1 | Combined filters | The school table and the school risk distribution ignored grade/subject filters. They showed the supplied unfiltered totals: 51 of 96 oracle combinations differed. | School rows and the attendance band are computed for the active scope. Zero enrollment in scope is "No Data". | Oracle: 0/96 differ. Unit and e2e tests. |
| 2 | Data quality / risk | Four schools report about 4,100–4,600 students in a single class, about 100× the median. This was not detected. District AA is Critical only because of one of them (30.1%; 59.1% without it). Grant AA is At Risk because of another (59.5%; 61.7% without it). | Outlier check (above 20× the median) in the validation report; ⚑ flags in tables; notice and insight showing the figure with and without the school; grant fact Q1 and a notice. Values are kept as reported. | Unit and e2e tests. Shown in the browser. |
| 3 | AI guardrails | The LLM's section headings were never checked, so invented claims could be put in a heading. | Headings always come from the section plan. | Unit test |
| 4 | AI guardrails | Numbers could hide after "Classes 6, 7 and …", inside `[...]`, in invented "Block 777", GRANT_ZZ_2099, or dates. | Only exact known identifiers are exempt. Dates, IDs, blocks, schools and school codes must occur in the facts. | Unit tests |
| 5 | AI guardrails | Any number from any fact was accepted, so a number could come from an unrelated fact or carry the wrong unit, sign or rounding (e.g. "fell 6.9 pp" for +6.9). | Numbers are checked only against the paragraph's own cited facts, at the written precision, with unit, sign and direction checks. | Unit tests |
| 6 | AI guardrails | Number words ("three hundred"), "doubled", "highest ever" and paragraphs with no citation were accepted. | Such words need a cited fact using the same word. Every paragraph must cite a fact. | Unit tests |
| 7 | AI guardrails | Districts were matched only in "District X" form, and a district review allowed all 38 districts. | Case-insensitive, plural and list matching. Only entities that occur in the report's facts are allowed. | Unit tests |
| 8 | AI guardrails | Causal wording ("because", "owing to", "boosted", "contributed to") passed. The media check could be skipped with any nearby "not". Press claims passed. | Wider lists. Only the exact disclaimers are exempt. | Unit tests |
| 9 | AI guardrails | Duplicate sections were accepted. | Each key must appear exactly once. | Unit test |
| 10 | AI fallback | A hanging provider could block the fallback for about 3 minutes (2 SDK retries × 45 s × 2 attempts). Building the provider could throw a 500. 400 errors were retried. Raw provider error text was returned to the client. | One overall deadline (25 s) with abort and a hard timeout; no SDK retries; `maxDuration = 60`; provider built safely; 4xx not retried; generic error text for the client, details logged on the server. | Unit tests (hanging mock falls back in under 2 s) |
| 11 | Security | CSV exports allowed spreadsheet formula injection. School names are free text from a form. | `csvCell` neutralises cells starting with `=`, `+`, `-` or `@`, but keeps negative numbers. | Unit test |
| 12 | Security | The upload endpoint read the whole request body into memory before checking its size. | `Content-Length` and content-type are checked first: 411, 413 or 415. | e2e test; curl check of a 7 MB upload → 413 |
| 13 | Security | LLM text went into the Markdown export unescaped. | Markup and links are rejected by the guardrails; the Markdown export escapes control characters. | Unit test |
| 14 | UI state | When a refetch failed, the page kept showing the previous scope's data under the new filter. "Generate" then produced a report for the wrong month. | The error state replaces the data. Generate is disabled while loading. | e2e test (simulated 500, then Retry) |
| 15 | UI state | Two quick filter changes (grade, then subject) dropped the first one, because the URL update hadn't landed yet. Found by the new e2e test. | Changes build on the pending URL. | e2e test; 50/50 repeated runs |
| 16 | UI state | A shared `?block=` link scoped the data to the block, but the block filter was disabled and couldn't be cleared. On /risk the block was invisible. | The URL is rewritten to the server's normalised filters once data loads; /risk drops the block parameter. | e2e test; browser check |
| 17 | Deployment | `/api/ai/status` was pre-rendered at build time, so the environment value would have been frozen. This was found during the first build. | `connection()` makes it dynamic. | Build output shows the route as dynamic (ƒ) |

Checked and found correct (no change needed):
- Weighted rate formulas.
- Attendance denominators for every grade and subject scope.
- Previous-month comparisons in the same scope.
- District and block aggregation.
- Finance once-per-line aggregation.
- The six risk boundaries.
- Evidence path handling.
- Keys staying on the server.
- No horizontal overflow at 375 px on the pages checked.

## Pending work

- A live LLM call (Anthropic or Gemini) has **not** been exercised, because no API key was available in the build environment. The provider code paths are typed, and the pipeline around them is unit-tested with a mock provider.
- Dark mode is not implemented (light theme only).
- Actions are not persisted. Owner, due date and status are proposed values only.

## Known issues

- The supplied data has 2,560 rows with attendance for undeclared grades or subjects. This is flagged, not corrected (see README §13).
- In the supplied finance data, some cumulative chains are off by ±1 and 39 line rates disagree with cumulative ÷ approved. These are flagged, and rates are recomputed.
- The supplied grant evidence rate uses a different denominator. This is documented in the reconciliation tables and in report fact S6.
- Invalid filter values in the URL (for example `?month=2031-01`) are ignored, and the app falls back to defaults instead of returning an error. Since the audit, the URL is also rewritten to the normalised filters, so what is shown always matches what is selected.
- Four schools have implausible class enrollments (about 4,100–4,600). They are flagged with a sensitivity figure but kept in the headline metrics, so District AA's Critical and Grant AA's At Risk statuses depend on them. Someone should confirm the source values with the program team.
- Residual guardrail risk: the noun after a number is not checked ("661 districts" passes if the cited fact is 661 school records). The live LLM path has still not been exercised with a real key; it is tested only with mock providers.
- The live Vercel deployment runs the pre-audit commit until these fixes are pushed.

## Deployment status

**Deployed on Vercel:** https://siksha-pulse.vercel.app. The Vercel GitHub check passed for the commit on `main`.

Verified on 2026-12-05 against the live URL:
- Every page (`/`, `/program`, `/risk`, `/review`, `/grants`, `/assistant`, `/data`) returns 200 and renders with no console errors.
- `/api/ai/status` reports deterministic mode, because no AI key is set on the deployment.
- `/api/program` gives the same September figures as local: 2,300 schools, 2,119 participating, 92.1% participation, 60.6% attendance.
- The grant report (AA, September) generates deterministically with 35 facts.
- The assistant declines an out-of-scope question.
- Evidence images are served.
