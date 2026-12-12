# P3-02 (`F-09` Part 2) — Owner Attendance Summary & `NFR-04`/`NFR-05` Verification Evidence Ledger

> **Status: STAGING PR CANDIDATE — AUTHOR-LOCAL FULL REGRESSION PASS ON `2974545c` (`38/38` FILES, `225/225` VITEST, `41/41` PYTHON, `npm run build` PASS; PENDING HOSTED CI, INDEPENDENT SIX-AXIS REVIEW & `sprint_3_staging` MERGE) — 2026-12-12**
> **Tracking Issue:** [Issue #90 (`P3-02 / Period 3`)](https://github.com/cottonlnwza/TTworkshop/issues/90) · **Policy Ref:** `main@c344943bb68591a36eeedd2aba141f7751e9bbf1` (`AGENTS.md` last modified `92daad8b`) · **Contract:** [`docs/contracts/f-09-filtering-attendance-reporting.md`](../contracts/f-09-filtering-attendance-reporting.md) (`v0.1.2`, accepted via [PR #78](https://github.com/cottonlnwza/TTworkshop/pull/78) / [Issue #70](https://github.com/cottonlnwza/TTworkshop/issues/70)) · **Policy:** [`DEC-09`](../decisions/dec-09-checkin-reporting-filtering.md) (`v0.1.1`)
> **Author:** `thananun-7203` (ComTon / Windows — zero GCP access used) · **Independent Reviewer:** `cottonlnwza` (ComGu / Mac)
> **Base:** `sprint_3_staging@a51dea73dece628538af1eaa3bd5d67e98467145` (includes merged `P3-01` / [PR #94](https://github.com/cottonlnwza/TTworkshop/pull/94) / [Issue #89](https://github.com/cottonlnwza/TTworkshop/issues/89) CLOSED, post-merge CI Run [`#48998456277`](https://github.com/cottonlnwza/TTworkshop/actions/runs/48998456277) SUCCESS).
> **Truthfulness & Boundary Notice:** This ledger records Author-local TDD **RED → GREEN** and full automated regression evidence on exact code commit `2974545cd3fc7707e3b6a26061665461add463c0` for **`F-09` Part 2 (`FR-14`, `BR-01`, `BR-15`, `NFR-01`, `NFR-04`, `NFR-05`: `AC/STS-F09-04..09`)**. Global full-product documentation reconciliation and backend auth/ownership audit remain tracked in [Issue #91 (`P3-03`)](https://github.com/cottonlnwza/TTworkshop/issues/91), `main` release & GCP deployment in [Issue #92 (`P3-04`)](https://github.com/cottonlnwza/TTworkshop/issues/92), and Independent UAT / Demo Video / Final PDF in [Issue #93 (`P3-05`)](https://github.com/cottonlnwza/TTworkshop/issues/93). This document does **not** claim hosted CI completion on the PR HEAD, independent Reviewer Formal `APPROVE`, `sprint_3_staging` merge, `main` release, or GCP deployment.

---

## 1. Commit Lineage & Schema Impact

| Milestone | Exact Commit SHA | Meaning |
|---|---|---|
| Base (`sprint_3_staging`) | `a51dea73dece628538af1eaa3bd5d67e98467145` | `sprint_3_staging` after independent Formal `APPROVE` & merge of [PR #94](https://github.com/cottonlnwza/TTworkshop/pull/94) (`P3-01` / Issue `#89` CLOSED) |
| **TDD RED Baseline** | Executed against `a51dea73` working tree | New `tests/f09-attendance.integration.test.ts` + `tests/f09-attendance.ui.test.tsx`: **`2 failed (2) | 8 failed | 1 passed (9)`** (`STS-F09-04..07` returned `404` before endpoint existed; all 4 Attendance Summary UI tests failed; `STS-F09-08` NFR-04 baseline passed) |
| **Implementation (`P3-02` API, UI, CSS & Tests)** | `cf70f9873597757be3e74f0526162b9a041be834` | Added `GET /api/v1/organizer/workshops/:id/attendance-summary` in `api/registrations.ts` (single authoritative PostgreSQL query, zero PII, `401`/`403`/`404`/`409 INVALID_STATE` on `DRAFT`), pre-body-parser `Cache-Control: no-store` in `api/app.ts`, race-guarded `Attendance summary` panel + post-check-in server refresh in `web/RegistrationViews.tsx`, responsive grid/header CSS in `web/style.css`, URL-routed summary mocks in `f04`/`f08`/`f09-filtering` UI tests (all existing assertions preserved), and full `f09-attendance` integration/UI/browser test suites |
| **Regression Hardening** | `2974545cd3fc7707e3b6a26061665461add463c0` | Changed summary landmark `aria-label` to `"Workshop summary"` (keeping visible `<h2>Attendance summary</h2>`) to avoid Playwright `getByLabel("Attendance")` strict-mode collision with `#roster-attendance` in `tests/f09-filtering.browser.test.ts`; gave `STS-F05-05` `wRace` a distinct non-overlapping schedule (`2026-12-12`) from `wFull` (`2026-12-10`) so Participant B does not trigger a 1-in-10 `BR-05b` `SCHEDULE_CONFLICT` during the 10-participant capacity race |

- **Schema migration impact:** **ZERO new SQL migrations** (`001`–`005` unchanged).

---

## 2. TDD RED → GREEN & Full Automated Regression Record (Author-Local)

Environment: ComTon (Windows), isolated loopback PostgreSQL (`ttworkshop_test` & `ttworkshop_seed_test`), local headless Chromium.

### 2.1 TDD RED → GREEN Progression
- **TDD RED (new tests executed against unimplemented `a51dea73`):**
  - Command: `npx vitest run tests/f09-attendance.integration.test.ts tests/f09-attendance.ui.test.tsx` (with `.env` loaded)
  - Observed Output: **`Test Files 2 failed (2) | Tests 8 failed | 1 passed (9)`** (`STS-F09-04..07` failed with `expected 404 to be 200/401`; 4 UI tests failed waiting for Attendance Summary region; `STS-F09-08` passed baseline).
- **TDD GREEN & Full Automated Regression Suite (exact code commit `2974545cd3fc7707e3b6a26061665461add463c0`):**

| Command | Result & Exact Counts | Provenance |
|---|---|---|
| `git diff --check sprint_3_staging..HEAD` | **PASS — 0 whitespace/conflict issues** | Author-local on `2974545c` |
| `npm run build` (`tsc --noEmit && vite build`) | **PASS — 0 TS errors, 20 modules transformed (323ms)** | Author-local on `2974545c` |
| `python -m unittest discover -s tests -p "test_*.py" -q` | **PASS — 41/41 tests passed, 0 failed, 0 skipped (0.010s)** | Author-local on `2974545c` |
| `npm test` (full Vitest suite: unit, PostgreSQL integration, concurrency, React UI, headless Chromium E2E) | **PASS — 38/38 files, 225/225 tests passed, 0 failed, 0 skipped (172.71s)** | Author-local on `2974545c` |

---

## 3. `NFR-04` Performance Benchmark Measurement (`STS-F09-08`)

Executed in `tests/f09-attendance.integration.test.ts` on exact commit `2974545cd3fc7707e3b6a26061665461add463c0` against isolated loopback PostgreSQL (`ttworkshop_test`, 100 seeded `PUBLISHED` workshops + active registrations, 10 concurrent authenticated Participant `GET /api/v1/workshops` calls via `Promise.all`):

| Workload | Requests | Returned Rows | `p50` (ms) | `p95` (ms) | `max` (ms) | Target (`DEC-09` §4) | Result |
|---|---:|---:|---:|---:|---:|---|---|
| Unfiltered `GET /api/v1/workshops` | 10 concurrent (all `200`) | 100 | `191.87` | **`212.29`** | `212.29` | `p95 <= 3000 ms` | **PASS** |
| Filtered `GET /api/v1/workshops?q=Cloud%20Benchmark&availability=open` | 10 concurrent (all `200`) | 20 | `29.78` | **`33.67`** | `33.67` | `p95 <= 3000 ms` | **PASS** |

---

## 4. `NFR-05` Responsive Viewport Matrix (`STS-F09-09`)

Executed in `tests/f09-attendance.browser.test.ts` on exact commit `2974545cd3fc7707e3b6a26061665461add463c0` using real headless Chromium (`playwright-core`) against live Express API + Vite frontend + isolated `ttworkshop_test` PostgreSQL, asserting `document.documentElement.scrollWidth <= window.innerWidth`:

| Screen / Journey | `375×812` (Mobile) | `1280×800` (Desktop) |
|---|---|---|
| Login screen (`/`) | **PASS** (zero horizontal overflow) | **PASS** (zero horizontal overflow) |
| Participant discovery list (`/`) | **PASS** (zero horizontal overflow) | **PASS** (zero horizontal overflow) |
| Participant filtered discovery (`q=Upcoming`) | **PASS** (zero horizontal overflow) | **PASS** (zero horizontal overflow) |
| Participant workshop detail (`article[aria-label="Workshop details"]`) | **PASS** (zero horizontal overflow) | **PASS** (zero horizontal overflow) |
| Participant My Registrations (`/my-registrations`) | **PASS** (zero horizontal overflow) | **PASS** (zero horizontal overflow) |
| Organizer My Workshops list (`/`) | **PASS** (zero horizontal overflow) | **PASS** (zero horizontal overflow) |
| Organizer Published Workshop Edit form (`#pub-edit-title`) | **PASS** (zero horizontal overflow) | **PASS** (zero horizontal overflow) |
| Organizer Roster + Live Attendance Summary + Post-Check-in Refresh & Reload (`/organizer/workshops/:id/registrations`) | **PASS** (`0%` → `100%`, `0` → `1`, persisted on reload, zero overflow) | **PASS** (`100%`, `1`, zero overflow) |

---

## 5. AC ↔ STS Verification Matrix (`P3-02` Scope)

| AC / STS ID | Status on `2974545c` | Actual Test File & Test Name | Notes |
|---|---|---|---|
| `AC-F09-04` / `STS-F09-04` | **PASS (Author-local)** | `tests/f09-attendance.integration.test.ts` :: `STS-F09-04` | Before start, during window, and exact inclusive boundary `now === ends_at`: `active_count=3`, `cancelled_count=1`, `checked_in_count=2`, `remaining_seats=7`, `attendance_rate_percent=66.67`, `no_show_count=0`, `workshop_ended=false`, `Cache-Control: no-store` |
| `AC-F09-05` / `STS-F09-05` | **PASS (Author-local)** | `tests/f09-attendance.integration.test.ts` :: `STS-F09-05` | Strictly after end (`now = ends_at + 1ms`): `workshop_ended=true`, `no_show_count=1` (`active - checked_in`), `CANCELLED` excluded from no-show & rate denominator |
| `AC-F09-06` / `STS-F09-06` | **PASS (Author-local)** | `tests/f09-attendance.integration.test.ts` :: `STS-F09-06` | Zero-active boundary with 2 `CANCELLED` rows (before and after `ends_at`): `attendance_rate_percent=0` (`Number.isFinite === true`), `no_show_count=0`, `remaining_seats=capacity` |
| `AC-F09-07` / `STS-F09-07` | **PASS (Author-local)** | `tests/f09-attendance.integration.test.ts` :: `STS-F09-07` | Enforces `401` anonymous, `403` Participant, `404` foreign PUBLISHED/foreign DRAFT/malformed/missing ID, `409 INVALID_STATE` on owned `DRAFT`, `Cache-Control: no-store` on all responses, exact 10-key allowlist, zero Participant PII |
| `AC-F09-08` / `STS-F09-08` | **PASS (Author-local)** | `tests/f09-attendance.integration.test.ts` :: `STS-F09-08 (NFR-04)` | 100 seeded workshops, 10 concurrent Participant GETs: unfiltered `p95=212.29ms`, filtered `p95=33.67ms` (both `<= 3000ms`) |
| `AC-F09-09` / `STS-F09-09` | **PASS (Author-local)** | `tests/f09-attendance.ui.test.tsx` (5/5) + `tests/f09-attendance.browser.test.ts` (1/1 Chromium E2E) | Attendance Summary panel (pending pre-end annotation, post-end count, `0%`, post-check-in server refresh, stale response & workshop-switch race protection, isolated summary error) + full `375×812` & `1280×800` zero-overflow responsive matrix |

---

## 6. Remaining Gates

1. Hosted GitHub Actions `CI Quality Gate` (`build-test`) on this PR HEAD.
2. Independent six-axis Formal `APPROVE` and teammate staging merge into `sprint_3_staging` by `cottonlnwza`.
3. Author post-merge verification on merged `sprint_3_staging` SHA, Kanban `Done / Period 3`, and Issue `#90` closure under separate post-merge completion authority.
4. Downstream Sprint 3 work: `P3-03` ([Issue #91](https://github.com/cottonlnwza/TTworkshop/issues/91)) Full-product documentation reconciliation & security audit; `P3-04` ([Issue #92](https://github.com/cottonlnwza/TTworkshop/issues/92)) Final `main` release, immutable tag & GCP deploy; `P3-05` ([Issue #93](https://github.com/cottonlnwza/TTworkshop/issues/93)) Independent UAT, Demo Video & Final PDF.
