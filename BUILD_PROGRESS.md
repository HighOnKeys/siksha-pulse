# BUILD_PROGRESS

Last updated: 2026-12-05. All data is synthetic assessment data.

## Completed features (implemented and verified in the running app)

| Phase | Status | Verified by |
|---|---|---|
| 1. Inspect: data audit of all 6 CSVs + 9 images | Done | Seed script output; `/data` page; findings in README §8 |
| 2. Architect: types, formulas, service layer | Done | `src/lib/types.ts`, README §6, §9–§13 |
| 3. Core: ingestion, metrics, risk engine, grants | Done | 99 unit tests |
| 4. Product: 7 pages (Overview, Program, Risk, Review, Grants, Assistant, Data) | Done | Browser check of every page; 6 Playwright tests |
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
- [x] Essential tests pass.
- [x] Production build succeeds.
- [x] README complete.
- [x] No inert buttons. Every control has an action or is disabled.
- [x] No hardcoded or fake metrics. Every figure is computed from the CSVs.

## Tests executed (actual runs, 2026-12-05)

```
npm run lint        → 0 problems
npm run typecheck   → 0 errors
npm test            → 6 files, 99 tests passed
npm run test:e2e    → 6 passed (Chromium, AI disabled, against the dev server)
npm run build       → compiled successfully; 19 routes; no errors or warnings
npx next start      → smoke test: all pages and APIs 200; deterministic report has 35 facts / 10 sections; evidence image 200
```

## Pending work

- A live LLM call (Anthropic or Gemini) has **not** been exercised, because no API key was available in the build environment. The provider code paths are typed, and the pipeline around them is unit-tested with a mock provider.
- Dark mode is not implemented (light theme only).
- Actions are not persisted. Owner, due date and status are proposed values only.

## Known issues

- The supplied data has 2,560 rows with attendance for undeclared grades or subjects. This is flagged, not corrected (see README §13).
- In the supplied finance data, some cumulative chains are off by ±1 and 39 line rates disagree with cumulative ÷ approved. These are flagged, and rates are recomputed.
- The supplied grant evidence rate uses a different denominator. This is documented in the reconciliation tables and in report fact S6.
- Invalid filter values in the URL (for example `?month=2031-01`) are ignored, and the app falls back to defaults instead of returning an error.

## Deployment status

**Deployed on Vercel:** https://siksha-pulse.vercel.app. The Vercel GitHub check passed for the commit on `main`.

Verified on 2026-12-05 against the live URL:
- Every page (`/`, `/program`, `/risk`, `/review`, `/grants`, `/assistant`, `/data`) returns 200 and renders with no console errors.
- `/api/ai/status` reports deterministic mode, because no AI key is set on the deployment.
- `/api/program` gives the same September figures as local: 2,300 schools, 2,119 participating, 92.1% participation, 60.6% attendance.
- The grant report (AA, September) generates deterministically with 35 facts.
- The assistant declines an out-of-scope question.
- Evidence images are served.
