# P3-01 (`F-09` Part 1) — Bounded Filtering & Search Evidence Ledger

> **Status: STAGING PR #94 CANDIDATE — ROUND 2 RE-REVIEW READY (`R-01`–`R-04` + AXIS 5 REMEDIATED; AUTHOR-LOCAL FULL REGRESSION PASS ON `c955bdb7`: `35/35` FILES, `208/208` VITEST, `41/41` PYTHON, `npm run build` PASS; PENDING ROUND 2 HOSTED CI, INDEPENDENT SIX-AXIS RE-REVIEW & `sprint_3_staging` MERGE) — 2026-12-12**
> **Tracking Issue:** [Issue #89 (`P3-01 / Period 3`)](https://github.com/cottonlnwza/TTworkshop/issues/89) · **PR:** [PR #94](https://github.com/cottonlnwza/TTworkshop/pull/94) · **Contract:** [`docs/contracts/f-09-filtering-attendance-reporting.md`](../contracts/f-09-filtering-attendance-reporting.md) (`v0.1.2`, accepted via [PR #78](https://github.com/cottonlnwza/TTworkshop/pull/78) / [Issue #70](https://github.com/cottonlnwza/TTworkshop/issues/70)) · **Policy:** [`DEC-09`](../decisions/dec-09-checkin-reporting-filtering.md) (`v0.1.1`)
> **Author:** `thananun-7203` (ComTon / Windows — zero GCP access used) · **Independent Reviewer:** `cottonlnwza` (ComGu / Mac)
> **Base:** `sprint_3_staging@c344943bb68591a36eeedd2aba141f7751e9bbf1` (cut from `origin/main@c344943` after Lab 7 release [PR #88](https://github.com/cottonlnwza/TTworkshop/pull/88)).
> **Truthfulness & Boundary Notice:** This ledger records Author-local TDD **RED → GREEN** and full automated regression evidence on Round 1 (`ba34fa52` / PR #94 Round 1 HEAD `847ca357`, Hosted CI Run `#48602511280` SUCCESS) and Round 2 remediation commit `c955bdb7b7aa4ae024511085b3f2440083905ae1` (`35/35` files, `208/208` Vitest, `41/41` Python, `npm run build` PASS). It covers **only `F-09` Part 1 (`FR-15`: `AC/STS-F09-01..03` + UI/E2E filter subset of `AC/STS-F09-09`)**. Owner Attendance Summary (`FR-14`, `BR-15`, `AC/STS-F09-04..07`) and `NFR-04`/`NFR-05` measurements (`AC/STS-F09-08..09`) remain planned under [Issue #90 (`P3-02`)](https://github.com/cottonlnwza/TTworkshop/issues/90), and global full-product documentation reconciliation is tracked under [Issue #91 (`P3-03`)](https://github.com/cottonlnwza/TTworkshop/issues/91). This document does **not** claim full `F-09` or NFR completion, Round 2 hosted CI completion on the new PR HEAD, independent Reviewer Formal `APPROVE`, `sprint_3_staging` merge, `main` release, or GCP deployment.

---

## 1. Commit Lineage & Schema Impact

| Milestone | Exact Commit SHA | Meaning |
|---|---|---|
| Base (`sprint_3_staging`) | `c344943bb68591a36eeedd2aba141f7751e9bbf1` | `sprint_3_staging` cut from `origin/main@c344943` (accepted `F-01`–`F-08` + Lab 7 `BR-05b` + accepted `F-09` contract #70) |
| **Round 1 TDD RED (test-only)** | `ef7b847f8454d4e869cd2b82f2f863b7e494ecfd` | Added `tests/f09-filtering.integration.test.ts` (`STS-F09-01`, `STS-F09-02`, `STS-F09-03`) and `tests/f09-filtering.ui.test.tsx` (3 React UI filter/empty-state/reset tests) before modifying `api/` or `web/` |
| **Round 1 TDD GREEN (implementation)** | `fe168089e65ae108b76dbb6b452df299756f4a8a` | Added `api/queryFilters.ts` and wired optional backward-compatible filters into `GET /api/v1/workshops`, `GET /api/v1/organizer/workshops`, and `GET /api/v1/organizer/workshops/:id/registrations` (`api/workshops.ts`, `api/registrations.ts`), plus responsive filter forms, empty states, and reset controls in `web/ParticipantApp.tsx`, `web/OrganizerApp.tsx`, `web/RegistrationViews.tsx`, and `web/style.css` |
| **Round 1 Chromium E2E** | `7e9a82c030325f8ab76cfbdc48a50cbe55d37493` | Added `tests/f09-filtering.browser.test.ts` exercising real headless Chromium UI → Express API → PostgreSQL filtering, empty states, and reset |
| **Round 1 Regression Remediation** | `ba34fa52866f04a392de9791f8a01502179aedb4` | Renamed Attendance `<option>` labels to `"Checked-in"` / `"Not checked-in"` (`web/RegistrationViews.tsx`) and updated 3 expired wall-clock test fixtures (`tests/f04.browser.test.ts`, `tests/f05.integration.test.ts`, `tests/workshop.integration.test.ts`) to dynamic +7d future dates (`35/35` files, `203/203` Vitest PASS) |
| **Round 1 Docs + CI Trigger** | `464eefd8` → `847ca35721bfc0d82ae7bf24536d151be7bfda17` | Added initial ledger and enabled `sprint_3_staging` in `.github/workflows/ci.yml`; Hosted CI `CI Quality Gate` Run [`#48602511280`](https://github.com/cottonlnwza/TTworkshop/actions/runs/48602511280/job/149352543862) **SUCCESS**; Independent Reviewer `cottonlnwza` submitted Round 1 Formal `REQUEST_CHANGES` (`R-01`–`R-04` + Axis 5) |
| **Round 2 Remediation (`R-01`–`R-04`)** | `c955bdb7b7aa4ae024511085b3f2440083905ae1` | **`R-01`:** After `checkInRegistration` succeeds while `attendance !== "ALL"`, re-fetches authoritative filtered roster (`load(undefined, false, currentFilters)`) so checked-in rows immediately disappear from `NOT_CHECKED_IN` and cursor resets (`web/RegistrationViews.tsx`), with React UI & live Chromium E2E regressions. **`R-02`:** Added monotonic `requestSeqRef` generation guard + immediate `nextCursor` clearing on replacement loads, discarding delayed stale responses/errors across Load-more→Apply, Apply→Load-more, and Load-more-error→Reset (`web/RegistrationViews.tsx`), with deterministic delayed-response UI tests. **`R-03`:** Replaced `Date.UTC(year, ...)` with `setUTCFullYear(year, ...)` so years `0001–0099` are ordered accurately (not mapped to `1901–1999`), and compared fractional seconds via arbitrary-length right-padded exact string comparison (zero 9-digit truncation) (`api/queryFilters.ts`), with API boundary regressions. **`R-04`:** Distinguished `undefined` from explicit `""` so `?availability=`, `?from=`, `?to=`, `?status=`, and `?attendance=` return `400 VALIDATION` across all 3 endpoints while blank trimmed `q` remains valid (`api/queryFilters.ts`), with negative API regressions. |

- **Schema migration impact:** **ZERO new SQL migrations** (`001`–`005` unchanged).
- **PostgreSQL `ESCAPE '\'` & ENUM handling:** Parameterized `ILIKE $p ESCAPE '\'` (written `"ESCAPE '\\'"` in TypeScript source so PostgreSQL receives a single-character `\` escape literal under `standard_conforming_strings = on`) and explicit `status::text = $p::text` casts against `workshop_status` and `registration_status` PostgreSQL ENUMs.

---

## 2. TDD RED → GREEN & Full Automated Regression Record (Author-Local)

Environment: ComTon (Windows), isolated loopback PostgreSQL (`ttworkshop_test` & `ttworkshop_seed_test`), local headless Chromium.

### 2.1 Round 1 TDD RED → GREEN (`ef7b847` → `fe16808` → `ba34fa52` / Hosted CI on `847ca357`)
- **RED (`ef7b847`):** `tests/f09-filtering.integration.test.ts` + `tests/f09-filtering.ui.test.tsx` → `Test Files 2 failed (2) | Tests 6 failed (6)`.
- **GREEN (`fe16808`):** `Test Files 2 passed (2) | Tests 6 passed (6)`.
- **Full Regression (`ba34fa52`):** `npm run build` PASS (270ms), Python `unittest` `41/41` PASS, `npm test` `35/35` files / `203/203` tests PASS (`0 failed, 0 skipped`).
- **Round 1 Hosted CI (`847ca357`):** [Run `#48602511280` / Job `#149352543862`](https://github.com/cottonlnwza/TTworkshop/actions/runs/48602511280/job/149352543862) — **SUCCESS**.

### 2.2 Round 2 Remediation (`R-01`–`R-04`) TDD RED → GREEN & Full Regression (`c955bdb7`)
- **TDD RED (new `R-01`–`R-04` tests executed against unfixed `847ca357`):**
  - Command: `node --env-file-if-exists=.env ./node_modules/vitest/vitest.mjs run tests/f09-filtering.integration.test.ts tests/f09-filtering.ui.test.tsx`
  - Observed Output: `Test Files 2 failed (2) | Tests 4 failed | 6 passed (10)`:
    - `R-03`: `from=0099-01-01T00:00:00Z&to=0100-01-01T00:00:00Z` returned `400` instead of `200` (`Date.UTC(99, ...)` bug).
    - `R-04`: `GET /api/v1/workshops?availability=` returned `200` instead of `400`.
    - `R-01`: Row `911` stayed visible as `Checked in` under `ACTIVE + NOT_CHECKED_IN` instead of showing filtered empty state.
    - `R-02`: Stale `Load more registrations` button stayed active during filter replacement.
- **TDD GREEN (targeted `f09-filtering.*` after fixes):**
  - Command: `node --env-file-if-exists=.env ./node_modules/vitest/vitest.mjs run tests/f09-filtering.integration.test.ts tests/f09-filtering.ui.test.tsx tests/f09-filtering.browser.test.ts`
  - Observed Output: **`Test Files 3 passed (3) | Tests 12 passed (12)`** (including `R-01` live Chromium E2E).
- **Full Automated Regression Suite (exact commit `c955bdb7b7aa4ae024511085b3f2440083905ae1`):**

| Command | Result & Exact Counts | Provenance |
|---|---|---|
| `git diff --check sprint_3_staging..HEAD` | **PASS — 0 whitespace/conflict issues** | Author-local on `c955bdb7` |
| `npm run build` (`tsc --noEmit && vite build`) | **PASS — 0 TS errors, 20 modules transformed (969ms)** | Author-local on `c955bdb7` |
| `python -m unittest discover -s tests -p "test_*.py" -q` | **PASS — 41/41 tests passed, 0 failed, 0 skipped (0.008s)** | Author-local on `c955bdb7` |
| `npm test` (full Vitest suite: unit, PostgreSQL integration, concurrency, React UI, headless Chromium E2E) | **PASS — 35/35 files, 208/208 tests passed, 0 failed, 0 skipped (243.08s)** | Author-local on `c955bdb7` |

---

## 3. AC ↔ STS & Round 1 Finding Verification Matrix (`P3-01` Scope)

| AC / STS / Finding ID | Status on `c955bdb7` | Actual Test File & Test Name | Notes |
|---|---|---|---|
| `AC-F09-01` / `STS-F09-01` | **PASS (Author-local)** | `tests/f09-filtering.integration.test.ts` :: `STS-F09-01` | Unfiltered ordering, `q` across `title`/`location`/`description`, literal `%`, `_`, `\` escaping (`ESCAPE '\'`), `availability` (`all`/`open`/`full`/`closed`), inclusive `from`/`to`, combined filters, `DRAFT` exclusion, `200 []` empty state |
| `AC-F09-02` / `STS-F09-02` | **PASS (Author-local)** | `tests/f09-filtering.integration.test.ts` :: `STS-F09-02` | `GET /api/v1/organizer/workshops` (`status` + escaped `q` + strict owner isolation) and `GET /api/v1/organizer/workshops/:id/registrations` (`status` + `attendance` + `limit=1` cursor pagination, `Cache-Control: no-store`, foreign Organizer `404`) |
| `AC-F09-03` / `STS-F09-03` | **PASS (Author-local)** | `tests/f09-filtering.integration.test.ts` :: `STS-F09-03`, `R-03`, `R-04` | Rejects bad enums, 101-char/NUL `q`, naive/malformed/reversed `from`/`to`, duplicate params, years `0001–0099` ordering + >9-digit fractional precision (`R-03`), and explicitly empty `availability=`/`from=`/`to=`/`status=`/`attendance=` (`R-04`) with `400 VALIDATION` |
| `AC-F09-09` *(filter UI/E2E subset)* + `R-01`, `R-02` | **PASS (Author-local)** | `tests/f09-filtering.ui.test.tsx` (5/5) + `tests/f09-filtering.browser.test.ts` (2/2 Chromium E2E) | Filter forms, empty states, reset, filter-preserving pagination, `R-01` check-in membership reconciliation under `ACTIVE + NOT_CHECKED_IN` (UI + live Chromium E2E), and `R-02` delayed-response race protection across Load-more/Apply/Reset. *(Attendance Summary & 375px/1280px `NFR-05` checks remain in `P3-02` #90.)* |

---

## 4. Remaining Gates

1. Hosted GitHub Actions `CI Quality Gate` (`build-test`) on new Round 2 PR #94 HEAD.
2. Independent six-axis Formal `APPROVE` and teammate staging merge into `sprint_3_staging` by `cottonlnwza`.
3. Author post-merge verification on merged `sprint_3_staging` SHA, Kanban `Done / Period 3`, and Issue `#89` closure under separate post-merge completion authority.
4. Downstream Sprint 3 work: `P3-02` ([Issue #90](https://github.com/cottonlnwza/TTworkshop/issues/90)) Owner Attendance Summary & `NFR-04`/`NFR-05`; `P3-03` ([Issue #91](https://github.com/cottonlnwza/TTworkshop/issues/91)) Full-product documentation reconciliation & security audit; `P3-04` ([Issue #92](https://github.com/cottonlnwza/TTworkshop/issues/92)) Main release & GCP deploy; `P3-05` ([Issue #93](https://github.com/cottonlnwza/TTworkshop/issues/93)) Independent UAT, Demo Video & Final PDF.
