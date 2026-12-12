# P3-01 (`F-09` Part 1) — Bounded Filtering & Search Evidence Ledger

> **Status: STAGING PR #94 CANDIDATE — ROUND 3 RE-REVIEW READY (`R-01b` + `R-05` REMEDIATED; AUTHOR-LOCAL FULL REGRESSION PASS ON `7dc480f0`: `35/35` FILES, `211/211` VITEST, `41/41` PYTHON, `npm run build` PASS; PENDING ROUND 3 HOSTED CI, INDEPENDENT SIX-AXIS RE-REVIEW & `sprint_3_staging` MERGE) — 2026-12-12**
> **Tracking Issue:** [Issue #89 (`P3-01 / Period 3`)](https://github.com/cottonlnwza/TTworkshop/issues/89) · **PR:** [PR #94](https://github.com/cottonlnwza/TTworkshop/pull/94) · **Policy Ref:** `main@c344943bb68591a36eeedd2aba141f7751e9bbf1` (`AGENTS.md` last modified `92daad8b`) · **Contract:** [`docs/contracts/f-09-filtering-attendance-reporting.md`](../contracts/f-09-filtering-attendance-reporting.md) (`v0.1.2`, accepted via [PR #78](https://github.com/cottonlnwza/TTworkshop/pull/78) / [Issue #70](https://github.com/cottonlnwza/TTworkshop/issues/70)) · **Policy:** [`DEC-09`](../decisions/dec-09-checkin-reporting-filtering.md) (`v0.1.1`)
> **Author:** `thananun-7203` (ComTon / Windows — zero GCP access used) · **Independent Reviewer:** `cottonlnwza` (ComGu / Mac)
> **Base:** `sprint_3_staging@c344943bb68591a36eeedd2aba141f7751e9bbf1` (cut from `origin/main@c344943` after Lab 7 release [PR #88](https://github.com/cottonlnwza/TTworkshop/pull/88)).
> **Truthfulness & Boundary Notice:** This ledger records Author-local TDD **RED → GREEN** and full automated regression evidence across Round 1 (`ba34fa52` / Hosted CI Run `#48602511280` SUCCESS on `847ca357`), Round 2 (`c955bdb7` / Hosted CI Run `#48984355843` SUCCESS on `9d34fa31`), and Round 3 (`7dc480f0197c1df236c79e33e5805a7184424afe`: `35/35` files, `211/211` Vitest, `41/41` Python, `npm run build` PASS). It covers **only `F-09` Part 1 (`FR-15`: `AC/STS-F09-01..03` + UI/E2E filter subset of `AC/STS-F09-09`)**. Owner Attendance Summary (`FR-14`, `BR-15`, `AC/STS-F09-04..07`) and `NFR-04`/`NFR-05` measurements (`AC/STS-F09-08..09`) remain planned under [Issue #90 (`P3-02`)](https://github.com/cottonlnwza/TTworkshop/issues/90), and global full-product documentation reconciliation is tracked under [Issue #91 (`P3-03`)](https://github.com/cottonlnwza/TTworkshop/issues/91). This document does **not** claim full `F-09` or NFR completion, Round 3 hosted CI completion on the new PR HEAD, independent Reviewer Formal `APPROVE`, `sprint_3_staging` merge, `main` release, or GCP deployment.

---

## 1. Commit Lineage & Schema Impact

| Milestone | Exact Commit SHA | Meaning |
|---|---|---|
| Base (`sprint_3_staging`) | `c344943bb68591a36eeedd2aba141f7751e9bbf1` | `sprint_3_staging` cut from `origin/main@c344943` (accepted `F-01`–`F-08` + Lab 7 `BR-05b` + accepted `F-09` contract #70) |
| **Round 1 TDD RED (test-only)** | `ef7b847f8454d4e869cd2b82f2f863b7e494ecfd` | Added `tests/f09-filtering.integration.test.ts` (`STS-F09-01`, `STS-F09-02`, `STS-F09-03`) and `tests/f09-filtering.ui.test.tsx` (3 React UI tests) before modifying `api/` or `web/` |
| **Round 1 TDD GREEN & E2E** | `fe168089` → `7e9a82c0` → `ba34fa52` → `847ca357` | Implemented `api/queryFilters.ts`, backend & UI filtering, Chromium E2E, expired wall-clock fixture date fixes, and `sprint_3_staging` CI trigger; Hosted CI Run [`#48602511280`](https://github.com/cottonlnwza/TTworkshop/actions/runs/48602511280/job/149352543862) **SUCCESS** (`203/203` Vitest); Round 1 Formal `REQUEST_CHANGES` (`R-01`–`R-04` + Axis 5) |
| **Round 2 Remediation (`R-01`–`R-04` + Axis 5)** | `c955bdb7` → `9d34fa31` | Remediated serial `R-01`, `R-02`, `R-03`, `R-04`, and Axis 5 docs/PR body; Hosted CI Run [`#48984355843`](https://github.com/cottonlnwza/TTworkshop/actions/runs/48984355843/job/150664274246) **SUCCESS** (`35/35` files, `208/208` Vitest, `41/41` Python, build PASS); Round 2 review disposed `R-02`, `R-03`, `R-04`, serial `R-01`, and Axis 5 (`PASS`), leaving 2 residual binding findings (`R-01b`, `R-05`) |
| **Round 3 Remediation (`R-01b` + `R-05`)** | `53c8cd7b` → `7dc480f0197c1df236c79e33e5805a7184424afe` | **`R-01b` (`web/RegistrationViews.tsx`):** Added `inFlightGetCountRef` & `activeWorkshopIdRef`; on replacement loads (`!append`) immediately clears stale `rows` and `nextCursor` (zero interactive stale rows); disables `Check in` during `loading`; after successful `POST .../check-in`, whenever `attendance !== "ALL"` OR any concurrent/post-preMutation GET occurred (`inFlightGetCountRef > 0 \|\| requestSeqRef !== preMutationSeq`), calls `load(undefined, false, currentFilters)` which increments `requestSeqRef` (invalidating pre-mutation GETs including Reset-to-`ALL`) and fetches authoritative post-commit membership with coherent pagination. Added deterministic deferred-fetch tests covering both POST-first and GET-first orders (`tests/f09-filtering.ui.test.tsx` :: `R-01b`). **`R-05` (`web/ParticipantApp.tsx`):** Labeled date-filter controls explicitly with configured timezone (`From (Asia/Bangkok)` / `To (Asia/Bangkok)` via `VITE_UNIVERSITY_TIMEZONE`) and updated `displayTime()` to display the configured university timezone (`YYYY-MM-DD HH:MM <TZ>`) alongside canonical UTC text (preserving `F-07` browser & UI deadline assertions unmodified). Added React UI (`tests/f09-filtering.ui.test.tsx` :: `R-05`) and live headless Chromium E2E (`tests/f09-filtering.browser.test.ts` :: `R-05 Browser E2E`) tests covering inclusive university-time boundaries, invalid reversed range (`400 VALIDATION`), and reset. |

- **Schema migration impact:** **ZERO new SQL migrations** (`001`–`005` unchanged).

---

## 2. TDD RED → GREEN & Full Automated Regression Record (Author-Local)

Environment: ComTon (Windows), isolated loopback PostgreSQL (`ttworkshop_test` & `ttworkshop_seed_test`), local headless Chromium.

### 2.1 Round 1 & Round 2 Hosted CI Record
- **Round 1 Hosted CI (`847ca357`):** [Run `#48602511280` / Job `#149352543862`](https://github.com/cottonlnwza/TTworkshop/actions/runs/48602511280/job/149352543862) — **SUCCESS** (`35/35` files, `203/203` Vitest, `41/41` Python, build PASS).
- **Round 2 Hosted CI (`9d34fa31`):** [Run `#48984355843` / Job `#150664274246`](https://github.com/cottonlnwza/TTworkshop/actions/runs/48984355843/job/150664274246) — **SUCCESS** (`35/35` files, `208/208` Vitest, `41/41` Python, build PASS).

### 2.2 Round 3 Remediation (`R-01b` + `R-05`) TDD RED → GREEN & Full Regression (`7dc480f0`)
- **TDD RED (new `R-01b` & `R-05` tests executed against unfixed `9d34fa31`):**
  - Command: `node --env-file-if-exists=.env ./node_modules/vitest/vitest.mjs run tests/f09-filtering.ui.test.tsx`
  - Observed Output: `Test Files 1 failed (1) | Tests 2 failed | 5 passed (7)`:
    - `R-01b`: failed (`expected "vi.fn()" to be called 5 times, but got 4 times` — post-commit reconciliation GET did not invalidate pre-mutation Reset-to-`ALL` GET).
    - `R-05`: failed (`Unable to find an element with the text: /2026-12-20 17:00 Asia\/Bangkok/` — Participant schedule displayed UTC only and `From`/`To` lacked timezone labels).
- **TDD GREEN (targeted `f07` + `f09` UI/Browser after `53c8cd7b` → `7dc480f0`):**
  - Command: `node --env-file-if-exists=.env ./node_modules/vitest/vitest.mjs run tests/f07.browser.test.ts tests/f07.ui.test.tsx tests/f09-filtering.ui.test.tsx tests/f09-filtering.browser.test.ts`
  - Observed Output: **`Test Files 4 passed (4) | Tests 14 passed (14)`** (`f07.browser` 1/1, `f07.ui` 3/3, `f09-filtering.ui` 7/7, `f09-filtering.browser` 3/3).
- **Full Automated Regression Suite (exact commit `7dc480f0197c1df236c79e33e5805a7184424afe`):**

| Command | Result & Exact Counts | Provenance |
|---|---|---|
| `git diff --check sprint_3_staging..HEAD` | **PASS — 0 whitespace/conflict issues** | Author-local on `7dc480f0` |
| `npm run build` (`tsc --noEmit && vite build`) | **PASS — 0 TS errors, 20 modules transformed (646ms)** | Author-local on `7dc480f0` |
| `python -m unittest discover -s tests -p "test_*.py" -q` | **PASS — 41/41 tests passed, 0 failed, 0 skipped (0.009s)** | Author-local on `7dc480f0` |
| `npm test` (full Vitest suite: unit, PostgreSQL integration, concurrency, React UI, headless Chromium E2E) | **PASS — 35/35 files, 211/211 tests passed, 0 failed, 0 skipped (184.05s)** | Author-local on `7dc480f0` |

---

## 3. AC ↔ STS & Review Finding Verification Matrix (`P3-01` Scope)

| AC / STS / Finding ID | Status on `7dc480f0` | Actual Test File & Test Name | Notes |
|---|---|---|---|
| `AC-F09-01` / `STS-F09-01` + `R-05` | **PASS (Author-local)** | `tests/f09-filtering.integration.test.ts` :: `STS-F09-01`; `tests/f09-filtering.ui.test.tsx` :: `R-05`; `tests/f09-filtering.browser.test.ts` :: `R-05 Browser E2E` | Unfiltered ordering, `q` escaping (`ESCAPE '\'`), `availability`, inclusive `from`/`to`, consistent `VITE_UNIVERSITY_TIMEZONE` (`Asia/Bangkok`) schedule display + labeled `From`/`To` inputs, invalid range alert, reset, `DRAFT` exclusion, `200 []` empty state |
| `AC-F09-02` / `STS-F09-02` | **PASS (Author-local)** | `tests/f09-filtering.integration.test.ts` :: `STS-F09-02` | `GET /api/v1/organizer/workshops` (`status` + escaped `q` + strict owner isolation) and `GET /api/v1/organizer/workshops/:id/registrations` (`status` + `attendance` + `limit=1` cursor pagination, `Cache-Control: no-store`, foreign Organizer `404`) |
| `AC-F09-03` / `STS-F09-03` + `R-03`, `R-04` | **PASS (Author-local)** | `tests/f09-filtering.integration.test.ts` :: `STS-F09-03`, `R-03`, `R-04` | Rejects bad enums, 101-char/NUL `q`, naive/malformed/reversed `from`/`to`, duplicate params, years `0001–0099` ordering + arbitrary-length fractional comparison (`R-03`), and explicitly empty `availability=`/`from=`/`to=`/`status=`/`attendance=` (`R-04`) with `400 VALIDATION` |
| `AC-F09-09` *(filter UI/E2E subset)* + `R-01`, `R-01b`, `R-02`, `R-05` | **PASS (Author-local)** | `tests/f09-filtering.ui.test.tsx` (7/7) + `tests/f09-filtering.browser.test.ts` (3/3 Chromium E2E) | Filter forms, empty states, reset, filter-preserving pagination, `R-01` filtered check-in reconciliation (UI + Chromium E2E), `R-01b` mutation/read invalidation & reconciliation across POST/Reset-to-`ALL` orderings + zero interactive stale rows, `R-02` GET-vs-GET race protection, and `R-05` university-timezone `From`/`To` E2E. *(Attendance Summary & 375px/1280px `NFR-05` checks remain in `P3-02` #90.)* |

---

## 4. Remaining Gates

1. Hosted GitHub Actions `CI Quality Gate` (`build-test`) on new Round 3 PR #94 HEAD.
2. Independent six-axis Formal `APPROVE` and teammate staging merge into `sprint_3_staging` by `cottonlnwza`.
3. Author post-merge verification on merged `sprint_3_staging` SHA, Kanban `Done / Period 3`, and Issue `#89` closure under separate post-merge completion authority.
4. Downstream Sprint 3 work: `P3-02` ([Issue #90](https://github.com/cottonlnwza/TTworkshop/issues/90)) Owner Attendance Summary & `NFR-04`/`NFR-05`; `P3-03` ([Issue #91](https://github.com/cottonlnwza/TTworkshop/issues/91)) Full-product documentation reconciliation & security audit; `P3-04` ([Issue #92](https://github.com/cottonlnwza/TTworkshop/issues/92)) Main release & GCP deploy; `P3-05` ([Issue #93](https://github.com/cottonlnwza/TTworkshop/issues/93)) Independent UAT, Demo Video & Final PDF.
