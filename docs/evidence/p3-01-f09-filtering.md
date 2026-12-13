# P3-01 (`F-09` Part 1) — Bounded Filtering & Search Evidence Ledger

> **Status: STAGING PR #94 CANDIDATE — ROUND 5 RE-REVIEW READY (`R-06b` REMEDIATED; AUTHOR-LOCAL FULL REGRESSION PASS ON `79cfdeba`: `35/35` FILES, `214/214` VITEST, `41/41` PYTHON, `npm run build` PASS; PENDING ROUND 5 HOSTED CI, INDEPENDENT SIX-AXIS RE-REVIEW & `sprint_3_staging` MERGE) — 2026-12-12**
> **Tracking Issue:** [Issue #89 (`P3-01 / Period 3`)](https://github.com/cottonlnwza/TTworkshop/issues/89) · **PR:** [PR #94](https://github.com/cottonlnwza/TTworkshop/pull/94) · **Policy Ref:** `main@c344943bb68591a36eeedd2aba141f7751e9bbf1` (`AGENTS.md` last modified `92daad8b`) · **Contract:** [`docs/contracts/f-09-filtering-attendance-reporting.md`](../contracts/f-09-filtering-attendance-reporting.md) (`v0.1.2`, accepted via [PR #78](https://github.com/cottonlnwza/TTworkshop/pull/78) / [Issue #70](https://github.com/cottonlnwza/TTworkshop/issues/70)) · **Policy:** [`DEC-09`](../decisions/dec-09-checkin-reporting-filtering.md) (`v0.1.1`)
> **Author:** `thananun-7203` (ComTon / Windows — zero GCP access used) · **Independent Reviewer:** `cottonlnwza` (ComGu / Mac)
> **Base:** `sprint_3_staging@c344943bb68591a36eeedd2aba141f7751e9bbf1` (cut from `origin/main@c344943` after Lab 7 release [PR #88](https://github.com/cottonlnwza/TTworkshop/pull/88)).
> **Truthfulness & Boundary Notice:** This ledger records Author-local TDD **RED → GREEN** and full automated regression evidence across Round 1 (`ba34fa52` / Hosted CI Run `#48602511280` SUCCESS on `847ca357`), Round 2 (`c955bdb7` / Hosted CI Run `#48984355843` SUCCESS on `9d34fa31`), Round 3 (`7dc480f0` / Hosted CI Run `#48989136181` SUCCESS on `f920eed4`), Round 4 (`1e1f5a87` / Hosted CI Run `#48991822290` SUCCESS on `27ea30ec`), and Round 5 (`79cfdebad1c829554b70f4c88b9c42a09df35291`: `35/35` files, `214/214` Vitest, `41/41` Python, `npm run build` PASS). It covers **only `F-09` Part 1 (`FR-15`: `AC/STS-F09-01..03` + UI/E2E filter subset of `AC/STS-F09-09`)**. Owner Attendance Summary (`FR-14`, `BR-15`, `AC/STS-F09-04..07`) and `NFR-04`/`NFR-05` measurements (`AC/STS-F09-08..09`) remain planned under [Issue #90 (`P3-02`)](https://github.com/cottonlnwza/TTworkshop/issues/90), and global full-product documentation reconciliation is tracked under [Issue #91 (`P3-03`)](https://github.com/cottonlnwza/TTworkshop/issues/91). This document does **not** claim full `F-09` or NFR completion, Round 5 hosted CI completion on the new PR HEAD, independent Reviewer Formal `APPROVE`, `sprint_3_staging` merge, `main` release, or GCP deployment.

---

## 1. Commit Lineage & Schema Impact

| Milestone | Exact Commit SHA | Meaning |
|---|---|---|
| Base (`sprint_3_staging`) | `c344943bb68591a36eeedd2aba141f7751e9bbf1` | `sprint_3_staging` cut from `origin/main@c344943` (accepted `F-01`–`F-08` + Lab 7 `BR-05b` + accepted `F-09` contract #70) |
| **Round 1 TDD RED → GREEN & E2E** | `ef7b847f` → `fe168089` → `7e9a82c0` → `ba34fa52` → `847ca357` | Implemented `api/queryFilters.ts`, backend & UI filtering, Chromium E2E, expired wall-clock fixture date fixes, and `sprint_3_staging` CI trigger; Hosted CI Run [`#48602511280`](https://github.com/cottonlnwza/TTworkshop/actions/runs/48602511280/job/149352543862) **SUCCESS** (`203/203` Vitest) |
| **Round 2 Remediation (`R-01`–`R-04` + Axis 5)** | `c955bdb7` → `9d34fa31` | Disposed `R-02`, `R-03`, `R-04`, serial `R-01`, and Axis 5 (`PASS`); Hosted CI Run [`#48984355843`](https://github.com/cottonlnwza/TTworkshop/actions/runs/48984355843/job/150664274246) **SUCCESS** (`208/208` Vitest) |
| **Round 3 Remediation (`R-01b` + `R-05`)** | `53c8cd7b` → `7dc480f0` → `f920eed4` | Disposed `R-01b` and `R-05` (`PASS`); Hosted CI Run [`#48989136181`](https://github.com/cottonlnwza/TTworkshop/actions/runs/48989136181/job/150679371117) **SUCCESS** (`211/211` Vitest) |
| **Round 4 Remediation (`R-06`)** | `1e1f5a87` → `27ea30ec` | Disposed original `R-06` (`PASS`); Hosted CI Run [`#48991822290`](https://github.com/cottonlnwza/TTworkshop/actions/runs/48991822290/job/150687916087) **SUCCESS** (`35/35` files, `213/213` Vitest, `41/41` Python, build PASS); Round 4 review raised 1 residual loading-lifecycle finding (`R-06b`) |
| **Round 5 Remediation (`R-06b`)** | `79cfdebad1c829554b70f4c88b9c42a09df35291` | **`R-06b` (`web/ParticipantApp.tsx`):** Unified `loadWorkshops` and `refreshAvailability` onto a single shared guarded list loader `fetchWorkshopList(filters, { showLoading, preserveDetail })` whose `finally` always releases `loading` when `listSeq === listRequestSeqRef.current` (success, failure, or background refresh superseding an active filter GET), while superseded requests return `"superseded"` without touching a newer request's `loading`, data, or error state. Added deterministic 4-scenario deferred-fetch test (`tests/f09-filtering.ui.test.tsx` :: `R-06b`: both response orders when Beta filter GET is pending as POST commits, refresh failure releasing loading + recoverable error, and later `Apply` `q=Gamma` superseding in-flight background refresh). |

- **Schema migration impact:** **ZERO new SQL migrations** (`001`–`005` unchanged).

---

## 2. TDD RED → GREEN & Full Automated Regression Record (Author-Local)

Environment: ComTon (Windows), isolated loopback PostgreSQL (`ttworkshop_test` & `ttworkshop_seed_test`), local headless Chromium.

### 2.1 Prior Hosted CI Runs
- **Round 1 (`847ca357`):** [Run `#48602511280` / Job `#149352543862`](https://github.com/cottonlnwza/TTworkshop/actions/runs/48602511280/job/149352543862) — **SUCCESS** (`203/203` Vitest, `41/41` Python).
- **Round 2 (`9d34fa31`):** [Run `#48984355843` / Job `#150664274246`](https://github.com/cottonlnwza/TTworkshop/actions/runs/48984355843/job/150664274246) — **SUCCESS** (`208/208` Vitest, `41/41` Python).
- **Round 3 (`f920eed4`):** [Run `#48989136181` / Job `#150679371117`](https://github.com/cottonlnwza/TTworkshop/actions/runs/48989136181/job/150679371117) — **SUCCESS** (`211/211` Vitest, `41/41` Python).
- **Round 4 (`27ea30ec`):** [Run `#48991822290` / Job `#150687916087`](https://github.com/cottonlnwza/TTworkshop/actions/runs/48991822290/job/150687916087) — **SUCCESS** (`213/213` Vitest, `41/41` Python).

### 2.2 Round 5 Remediation (`R-06b`) TDD RED → GREEN & Full Regression (`79cfdeba`)
- **TDD RED (new `R-06b` test executed against unfixed `27ea30ec`):**
  - Command: `node --env-file-if-exists=.env ./node_modules/vitest/vitest.mjs run tests/f09-filtering.ui.test.tsx`
  - Observed Output: `Test Files 1 failed (1) | Tests 1 failed | 9 passed (10)` — DOM remained stuck on `<p role="status">Loading workshops…</p>` with `Apply filters`, `Reset filters`, and `Refresh workshops` all `disabled`.
- **TDD GREEN (targeted UI suite after `fetchWorkshopList` unification):**
  - Command: `node --env-file-if-exists=.env ./node_modules/vitest/vitest.mjs run tests/f09-filtering.ui.test.tsx tests/f03.ui.test.tsx tests/f05.ui.test.tsx tests/f07.ui.test.tsx`
  - Observed Output: **`Test Files 4 passed (4) | Tests 23 passed (23)`** (`f09-filtering.ui` 10/10, `f03.ui` 6/6, `f05.ui` 4/4, `f07.ui` 3/3).
- **Full Automated Regression Suite (exact commit `79cfdebad1c829554b70f4c88b9c42a09df35291`):**

| Command | Result & Exact Counts | Provenance |
|---|---|---|
| `git diff --check sprint_3_staging..HEAD` | **PASS — 0 whitespace/conflict issues** | Author-local on `79cfdeba` |
| `npm run build` (`tsc --noEmit && vite build`) | **PASS — 0 TS errors, 20 modules transformed (332ms)** | Author-local on `79cfdeba` |
| `python -m unittest discover -s tests -p "test_*.py" -q` | **PASS — 41/41 tests passed, 0 failed, 0 skipped (0.008s)** | Author-local on `79cfdeba` |
| `npm test` (full Vitest suite: unit, PostgreSQL integration, concurrency, React UI, headless Chromium E2E) | **PASS — 35/35 files, 214/214 tests passed, 0 failed, 0 skipped (151.71s)** | Author-local on `79cfdeba` |

---

## 3. AC ↔ STS & Review Finding Verification Matrix (`P3-01` Scope)

| AC / STS / Finding ID | Status on `79cfdeba` | Actual Test File & Test Name | Notes |
|---|---|---|---|
| `AC-F09-01` / `STS-F09-01` + `R-05`, `R-06`, `R-06b` | **PASS (Author-local)** | `tests/f09-filtering.integration.test.ts` :: `STS-F09-01`; `tests/f09-filtering.ui.test.tsx` :: `R-05`, `R-06` (×2), `R-06b` (4 scenarios); `tests/f09-filtering.browser.test.ts` :: `R-05 Browser E2E` | Unfiltered ordering, `q` escaping (`ESCAPE '\'`), `availability`, inclusive `from`/`to`, `VITE_UNIVERSITY_TIMEZONE` aligned display + labeled `From`/`To`, `R-06`/`R-06b` unified guarded list loader & loading lifecycle ownership, `DRAFT` exclusion, `200 []` empty state |
| `AC-F09-02` / `STS-F09-02` | **PASS (Author-local)** | `tests/f09-filtering.integration.test.ts` :: `STS-F09-02` | `GET /api/v1/organizer/workshops` (`status` + escaped `q` + strict owner isolation) and `GET /api/v1/organizer/workshops/:id/registrations` (`status` + `attendance` + `limit=1` cursor pagination, `Cache-Control: no-store`, foreign Organizer `404`) |
| `AC-F09-03` / `STS-F09-03` + `R-03`, `R-04` | **PASS (Author-local)** | `tests/f09-filtering.integration.test.ts` :: `STS-F09-03`, `R-03`, `R-04` | Rejects bad enums, 101-char/NUL `q`, naive/malformed/reversed `from`/`to`, duplicate params, years `0001–0099` ordering + arbitrary-length fractional comparison (`R-03`), and explicitly empty `availability=`/`from=`/`to=`/`status=`/`attendance=` (`R-04`) with `400 VALIDATION` |
| `AC-F09-09` *(filter UI/E2E subset)* + `R-01`, `R-01b`, `R-02`, `R-05`, `R-06`, `R-06b` | **PASS (Author-local)** | `tests/f09-filtering.ui.test.tsx` (10/10) + `tests/f09-filtering.browser.test.ts` (3/3 Chromium E2E) | Filter forms, empty states, reset, pagination, `R-01`/`R-01b` roster check-in reconciliation, `R-02` roster GET-vs-GET race protection, `R-05` university-timezone `From`/`To`, and `R-06`/`R-06b` participant refresh/detail/loading lifecycle protection. *(Attendance Summary & 375px/1280px `NFR-05` remain in `P3-02` #90.)* |

---

## 4. Remaining Gates

1. Hosted GitHub Actions `CI Quality Gate` (`build-test`) on new Round 5 PR #94 HEAD.
2. Independent six-axis Formal `APPROVE` and teammate staging merge into `sprint_3_staging` by `cottonlnwza`.
3. Author post-merge verification on merged `sprint_3_staging` SHA, Kanban `Done / Period 3`, and Issue `#89` closure under separate post-merge completion authority.
4. Downstream Sprint 3 work: `P3-02` ([Issue #90](https://github.com/cottonlnwza/TTworkshop/issues/90)) Owner Attendance Summary & `NFR-04`/`NFR-05`; `P3-03` ([Issue #91](https://github.com/cottonlnwza/TTworkshop/issues/91)) Full-product documentation reconciliation & security audit; `P3-04` ([Issue #92](https://github.com/cottonlnwza/TTworkshop/issues/92)) Main release & GCP deploy; `P3-05` ([Issue #93](https://github.com/cottonlnwza/TTworkshop/issues/93)) Independent UAT, Demo Video & Final PDF.
