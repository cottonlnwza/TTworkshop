# P3-01 (`F-09` Part 1) — Bounded Filtering & Search Evidence Ledger

> **Status: STAGING PR CANDIDATE — AUTHOR-LOCAL FULL REGRESSION PASS ON `ba34fa52` (`35/35` FILES, `203/203` VITEST, `41/41` PYTHON, `npm run build` PASS; PENDING HOSTED CI, INDEPENDENT SIX-AXIS REVIEW & `sprint_3_staging` MERGE) — 2026-12-11**
> **Tracking Issue:** [Issue #89 (`P3-01 / Period 3`)](https://github.com/cottonlnwza/TTworkshop/issues/89) · **Contract:** [`docs/contracts/f-09-filtering-attendance-reporting.md`](../contracts/f-09-filtering-attendance-reporting.md) (`v0.1.2`, accepted via [PR #78](https://github.com/cottonlnwza/TTworkshop/pull/78) / [Issue #70](https://github.com/cottonlnwza/TTworkshop/issues/70)) · **Policy:** [`DEC-09`](../decisions/dec-09-checkin-reporting-filtering.md) (`v0.1.1`)
> **Author:** `thananun-7203` (ComTon / Windows — zero GCP access used) · **Independent Reviewer:** `cottonlnwza` (ComGu / Mac)
> **Base:** `sprint_3_staging@c344943bb68591a36eeedd2aba141f7751e9bbf1` (cut from `origin/main@c344943` after Lab 7 release [PR #88](https://github.com/cottonlnwza/TTworkshop/pull/88)).
> **Truthfulness & Boundary Notice:** This ledger records Author-local TDD **RED → GREEN** and full automated regression evidence on commit `ba34fa52866f04a392de9791f8a01502179aedb4`. It covers **`F-09` Part 1 (`FR-15`: `AC/STS-F09-01..03` + UI/E2E filter portion of `AC/STS-F09-09`)**. Owner Attendance Summary (`AC/STS-F09-04..07`) and `NFR-04`/`NFR-05` measurements (`AC/STS-F09-08..09`) belong to [Issue #90 (`P3-02`)](https://github.com/cottonlnwza/TTworkshop/issues/90). This document does **not** claim hosted GitHub Actions CI completion on PR HEAD, independent Reviewer Formal `APPROVE`, `sprint_3_staging` merge, `main` release, or GCP deployment.

---

## 1. Commit Lineage & Schema Impact

| Milestone | Exact Commit SHA | Meaning |
|---|---|---|
| Base (`sprint_3_staging`) | `c344943bb68591a36eeedd2aba141f7751e9bbf1` | `sprint_3_staging` cut from `origin/main@c344943` (accepted `F-01`–`F-08` + Lab 7 `BR-05b` + accepted `F-09` contract #70) |
| **TDD RED (test-only)** | `ef7b847f8454d4e869cd2b82f2f863b7e494ecfd` | Added `tests/f09-filtering.integration.test.ts` (`STS-F09-01`, `STS-F09-02`, `STS-F09-03`) and `tests/f09-filtering.ui.test.tsx` (3 React UI filter/empty-state/reset tests) before modifying `api/` or `web/` |
| **TDD GREEN (implementation)** | `fe168089e65ae108b76dbb6b452df299756f4a8a` | Added `api/queryFilters.ts` (strict query validation, single-string enforcement, `ESCAPE '\'` wildcard escaping, exact `BigInt` nanosecond ISO-offset timestamp comparison) and wired optional backward-compatible filters into `GET /api/v1/workshops`, `GET /api/v1/organizer/workshops`, and `GET /api/v1/organizer/workshops/:id/registrations` (`api/workshops.ts`, `api/registrations.ts`), plus responsive filter forms, empty states, and reset controls in `web/ParticipantApp.tsx`, `web/OrganizerApp.tsx`, `web/RegistrationViews.tsx`, and `web/style.css` |
| **Chromium E2E test** | `7e9a82c030325f8ab76cfbdc48a50cbe55d37493` | Added `tests/f09-filtering.browser.test.ts` exercising real headless Chromium UI → Express API → PostgreSQL filtering, empty states, and reset across Participant discovery, Organizer list, and Organizer roster |
| **Full-regression remediation** | `ba34fa52866f04a392de9791f8a01502179aedb4` | (1) Renamed Organizer roster Attendance `<option>` labels from `"Checked in"` / `"Not checked in"` to `"Checked-in"` / `"Not checked-in"` in `web/RegistrationViews.tsx` to avoid colliding with `F-08`'s `/Checked in/i` DOM assertions (`tests/f08.ui.test.tsx`, `tests/f08.browser.test.ts`); (2) Updated 3 pre-existing wall-clock test fixtures (`tests/f04.browser.test.ts`, `tests/f05.integration.test.ts` `STS-F05-09`, `tests/workshop.integration.test.ts` `STS-F02-12c`) from hardcoded `2026-12-01` / `2026-12-10` dates (which expired once real wall-clock reached `2026-12-11`) to dynamic future dates (+7 days) |

- **Schema migration impact:** **ZERO new SQL migrations** (`001`–`005` unchanged).
- **PostgreSQL `ESCAPE '\'` & ENUM handling:** Uses parameterized `ILIKE $p ESCAPE '\'` (written `"ESCAPE '\\'"` in TypeScript source so PostgreSQL receives a single-character `\` escape literal under `standard_conforming_strings = on`) and explicit `status::text = $p::text` casts against `workshop_status` and `registration_status` PostgreSQL ENUMs.

---

## 2. TDD RED → GREEN & Full Automated Regression Record (Author-Local)

Environment: ComTon (Windows), isolated loopback PostgreSQL (`ttworkshop_test` & `ttworkshop_seed_test`), local headless Chromium.

### 2.1 Step 1 — TDD RED (on `ef7b847f8454d4e869cd2b82f2f863b7e494ecfd`)
- **Command:** `node --env-file-if-exists=.env ./node_modules/vitest/vitest.mjs run tests/f09-filtering.integration.test.ts tests/f09-filtering.ui.test.tsx`
- **Actual Observed Output:**
  - `Test Files 2 failed (2)` | `Tests 6 failed (6)`
  - `STS-F09-01`: failed (`GET /api/v1/workshops?q=100%` returned all 7 published workshops unfiltered).
  - `STS-F09-02`: failed (`GET /api/v1/organizer/workshops?status=DRAFT&q=50%` returned both workshops unfiltered).
  - `STS-F09-03`: failed (`GET /api/v1/workshops?availability=invalid` returned `200` instead of `400 VALIDATION`).
  - All 3 UI filter tests failed (`Unable to find a label with the text of: Search` / `Status`).

### 2.2 Step 2 — TDD GREEN (on `fe168089e65ae108b76dbb6b452df299756f4a8a`)
- **Command:** `node --env-file-if-exists=.env ./node_modules/vitest/vitest.mjs run tests/f09-filtering.integration.test.ts tests/f09-filtering.ui.test.tsx`
- **Actual Observed Output:** `Test Files 2 passed (2)` | `Tests 6 passed (6)` (`0 failed, 0 skipped`).

### 2.3 Step 3 — Full Automated Regression Suite (on `ba34fa52866f04a392de9791f8a01502179aedb4`)

| Command | Result & Exact Counts | Provenance |
|---|---|---|
| `git diff --check sprint_3_staging..HEAD` | **PASS — 0 whitespace/conflict issues** | Author-local on `ba34fa52` |
| `npm run build` (`tsc --noEmit && vite build`) | **PASS — 0 TS errors, 20 modules transformed (270ms)** | Author-local on `ba34fa52` |
| `python -m unittest discover -s tests -p "test_*.py" -q` | **PASS — 41/41 tests passed, 0 failed, 0 skipped (0.006s)** | Author-local on `ba34fa52` |
| `npm test` (full Vitest suite: unit, PostgreSQL integration, concurrency, React UI, headless Chromium E2E) | **PASS — 35/35 files, 203/203 tests passed, 0 failed, 0 skipped (151.20s)** | Author-local on `ba34fa52` |

---

## 3. AC ↔ STS Verification Matrix (`P3-01` Scope)

| AC / STS ID | Status on `ba34fa52` | Actual Test File & Test Name | Notes |
|---|---|---|---|
| `AC-F09-01` / `STS-F09-01` | **PASS (Author-local)** | `tests/f09-filtering.integration.test.ts` :: `STS-F09-01` | Verifies unfiltered ordering, `q` search across `title`/`location`/`description`, literal `%`, `_`, and `\` escaping without matching look-alikes or triggering SQLSTATE `22025`, `availability` (`all`/`open`/`full`/`closed` incl. manual closure & exact deadline boundary), inclusive `from`/`to`, combined filters, `DRAFT` exclusion, and `200 []` empty state |
| `AC-F09-02` / `STS-F09-02` | **PASS (Author-local)** | `tests/f09-filtering.integration.test.ts` :: `STS-F09-02` | Verifies `GET /api/v1/organizer/workshops` (`status` + escaped `q` + strict owner isolation against Organizer B) and `GET /api/v1/organizer/workshops/:id/registrations` (`status` + `attendance` + `limit=1` cursor pagination traversal, `Cache-Control: no-store`, foreign Organizer `404`) |
| `AC-F09-03` / `STS-F09-03` | **PASS (Author-local)** | `tests/f09-filtering.integration.test.ts` :: `STS-F09-03` | Verifies `400 VALIDATION` for bad `availability`, case-mismatched enum, 101-char `q`, NUL byte in `q`, naive/malformed/impossible `from`/`to`, `from > to` (including microsecond precision), repeated duplicate query params, bad Organizer `status`, and bad roster `status`/`attendance` |
| `AC-F09-09` *(filter UI/E2E subset)* | **PASS (Author-local)** | `tests/f09-filtering.ui.test.tsx` (3/3) + `tests/f09-filtering.browser.test.ts` (1/1 Chromium E2E) | Verifies filter forms, empty-state messaging (`"No workshops match your current filters"` / `"No registrations match your current filters"`), filter-preserving pagination, and `Reset filters` across `ParticipantApp`, `OrganizerApp`, and `OrganizerRegistrationRoster`. *(Responsive 375px/1280px `NFR-05` & Attendance Summary UI checks complete in `P3-02` #90.)* |

---

## 4. Remaining Gates

1. Hosted GitHub Actions `CI Quality Gate` (`build-test`) on PR HEAD.
2. Independent six-axis Formal `APPROVE` and teammate merge into `sprint_3_staging` by `cottonlnwza`.
3. Author post-merge verification on merged `sprint_3_staging` SHA, Kanban `Done / Period 3`, and Issue `#89` closure under separate post-merge completion authority.
4. Downstream Sprint 3 work: `P3-02` ([Issue #90](https://github.com/cottonlnwza/TTworkshop/issues/90)) Attendance Summary & `NFR-04`/`NFR-05`, `P3-03` ([Issue #91](https://github.com/cottonlnwza/TTworkshop/issues/91)) Docs/Traceability/Security Audit, `P3-04` ([Issue #92](https://github.com/cottonlnwza/TTworkshop/issues/92)) Main Release & GCP Deploy, `P3-05` ([Issue #93](https://github.com/cottonlnwza/TTworkshop/issues/93)) UAT, Video & Final PDF.
