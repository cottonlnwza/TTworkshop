# P3-03 — Final baseline reconciliation, security and QA evidence

**Issue:** [#91](https://github.com/cottonlnwza/TTworkshop/issues/91), Period 3. Author: cottonlnwza; independent Reviewer: thananun-7203. Candidate, 2026-12-13 ICT; no self-approval or merge. Canonical policy main@c344943bb68591a36eeedd2aba141f7751e9bbf1. Dependencies #89/#90 merged, closed and Done. Base sprint_3_staging@7b0e0c559324ffe5bf63ab28e82af18d8b9d76e9.

## 1. Reconciliation and scope

All 161 tracked base files were read programmatically and the current requirements, contracts, application routes, migrations, tests, workflow configuration and historical evidence inspected. Current README, SRS, feature inventory, system SDS, contract index, feature contract status overlays and F-09 contract reflect integrated behavior. The [final matrix](../traceability.md) maps all 39 requirement IDs (15 FR, 17 BR including BR-05b, 7 NFR) to executed checks, outcomes and version. The 94 AC/STS design pairs remain intact. Historical dated evidence is retained; no new product feature or migration. Final main/tag/GCP (#92) and independent UAT/PDF/video (#93) are explicitly separate.

## 2. Backend security audit — BR-01, NFR-01

Executable evidence: [final-security.integration.test.ts](../../tests/final-security.integration.test.ts), real Express and PostgreSQL; two synthetic Participants, two synthetic Organizers, private draft, published workshops and registrations. Every denial asserts the exact safe error envelope (no data), and protected resource probes compare full workshops/registrations snapshots before and after. For writes, wrong Origin also returns 403 FORBIDDEN_ORIGIN. Public login, bad credentials, revoked/expired sessions, hash storage and logout are independently covered by existing auth.integration.test.ts. Auth /me and logout accept either authenticated role; no arbitrary owner ID is accepted.

| Method / API v1 path or variant | Allowed role | Anonymous | Wrong role | Foreign owner |
|---|---|---|---|---|
| POST /workshops | Organizer | 401 | 403 | N/A; owner from session |
| GET /organizer/workshops (filtered) | Organizer | 401 | 403 | Scoped list; own records only |
| GET /organizer/workshops/:id | Organizer | 401 | 403 | 404 |
| PATCH /organizer/workshops/:id (draft) | Organizer | 401 | 403 | 404 |
| POST /organizer/workshops/:id/publish | Organizer | 401 | 403 | 404 |
| PATCH /organizer/workshops/:id (published) | Organizer | 401 | 403 | 404 |
| PATCH /organizer/workshops/:id/registration-deadline | Organizer | 401 | 403 | 404 |
| POST /organizer/workshops/:id/close-registration | Organizer | 401 | 403 | 404 |
| POST /organizer/workshops/:id/reopen-registration | Organizer | 401 | 403 | 404 |
| GET /organizer/workshops/:id/registrations (filtered) | Organizer | 401 | 403 | 404 |
| POST /organizer/workshops/:id/registrations/:registrationId/check-in | Organizer | 401 | 403 | 404 |
| GET /organizer/workshops/:id/attendance-summary | Organizer | 401 | 403 | 404 |
| GET /workshops (filtered) | Participant | 401 | 403 | N/A; published only |
| GET /workshops/:id | Participant | 401 | 403 | N/A; hidden drafts 404 |
| POST /workshops/:id/registrations | Participant | 401 | 403 | N/A; session Participant, hidden draft 404 |
| GET /me/registrations | Participant | 401 | 403 | Scoped list; own records only |
| GET /me/registrations/:id | Participant | 401 | 403 | 404 |
| POST /me/registrations/:id/cancel | Participant | 401 | 403 | 404 |
| GET /auth/me; POST /auth/logout | Either authenticated role | 401 | N/A | N/A; session identity |

All 18 feature probes plus three composite/boundary tests passed (21/21). Composite tests verify session identity, owner-filtered lists, published-only discovery, hidden draft denial, cross-workshop check-in denial, attendance summary exact DTO keys and no-store, and malformed/out-of-range/missing publish IDs. BR-05b is separately exercised by STS-F03-14–17 including adjacency, cancellation, concurrent conflicts, precision R-01 and restricted DB privilege tests. These are reproducible local security checks, not a production penetration test.

### New defect: malformed publish ID

An authenticated owning Organizer submitting a nonnumeric publish ID received HTTP 500 rather than safe 404; the publish route lacked the same bounded ID guard used by neighboring routes. Test-only RED bce08b660b8c068cc195d6b24b286ecf4a816d59: 20 passed, 1 failed (expected 404, received 500). Fix ef3f4a402fefc1feba202aefcb230592c7a56efc adds validId before any database call, normalizes Express route parameter type; GREEN 21/21. The regression tests malformed text, beyond signed BIGINT and nonexistent IDs, no resource mutation. No authorization bypass or exposed private data observed. Existing valid publication behavior unchanged in full suite.

## 3. Executed verification

Exact code/test commit **985917bd466513b5943446cc2b212682b1e0b816** (responsive regression added after initial GREEN). Documentation reconciliation follows in a separate commit; PR CI must validate exact new head. Environment: ComGu Core macOS, Node 25.8.0, npm 11.11.0, native PostgreSQL 15.15 loopback, real Google Chrome headless, configured Asia/Bangkok timezone. Isolated test databases ttworkshop_test and ttworkshop_seed_test; test database guard enabled; no production DB or GCP access.

Reproduce with the README setup: create both isolated databases on a local PostgreSQL server, set PG_TEST_URL and PG_SEED_TEST_URL to their respective local connection URLs (never production credentials), install npm ci, set CHROME_PATH to a local Chrome executable if needed, then run:

    npm test -- tests/final-security.integration.test.ts
    npm test
    npm run build
    python3 -m unittest discover -s tests -p 'test_*.py' -q
    npm audit --omit=dev --audit-level=high --json
    git diff --check

| Check | Actual outcome |
|---|---|
| RED security test-only | 20 pass / 1 fail (500 vs 404) |
| GREEN targeted audit | 21/21 PASS |
| Initial full regression on ef3f4a4 | 246/246, 39 files, 64.42 s |
| Final full regression on 985917b | 246/246, 39 files, 59.24 s; exit 0 |
| TypeScript/Vite build | PASS |
| Python | 41/41 PASS |
| Production npm dependency audit | 0 total vulnerabilities reported |
| NFR-03 capacity race | F03-06 PASS: 10 simultaneous Participants, one successful registration, one ACTIVE row; F07-04 concurrent capacity edit PASS |
| NFR-04 performance | F09-08 PASS, local seeded data; see table below |
| NFR-05 responsive | F09-09 PASS on real Chrome, 375×812 and 1280×800; populated roster/summary, empty filtered states, reset, check-in refresh/reload; zero horizontal overflow |

| NFR-04 scenario (100 published workshops, 10 concurrent GETs) | p50 ms | p95 ms | Max ms | Target |
|---|---:|---:|---:|---|
| Unfiltered, 100 rows | 9.64 | 13.02 | 13.02 | p95 ≤ 3000 ms: PASS |
| Filtered, 20 rows | 4.46 | 4.74 | 4.74 | p95 ≤ 3000 ms: PASS |

These latency results are not Cloud Run load measurements. Exact source tests: [capacity](../../tests/f03.integration.test.ts), [attendance/performance](../../tests/f09-attendance.integration.test.ts), [responsive](../../tests/f09-attendance.browser.test.ts). Full regression includes all feature integration/UI/browser tests, migration/schema, seed idempotency, DB privilege and test DB guard. Prior Docker and GCP evidence retained, not rerun here (local Docker daemon unavailable; native isolated PostgreSQL used). Final release/runtime checks remain #92.

## 4. Final defect and technical debt register

| ID / scope | Problem and consequence | Disposition / evidence |
|---|---|---|
| DEF-TTW-TH038-01 / Lab 6 | NUL-containing login input caused 500 | Fixed PR #64/#65; main 4efbcfa; independent TH-038 retest [Issue #63](https://github.com/cottonlnwza/TTworkshop/issues/63#issuecomment-7094316414). Auth regressions pass on candidate. |
| R-01 / Lab 7 | Timestamp precision at overlap boundaries | Fixed PR #87, staging 04504644; main c344943b PR #88; adjacency/sub-ms/concurrent tests PASS. |
| R-01/R-02/R-03 / F-07 | Timestamp truncation, deadline display, pre-lock time sample | Fixed within PR #77; [ledger](p2-05-f07.md); regression PASS. |
| R-06b / F-09 | Stale response/loading state after mutation | Fixed in PR #94 (79cfdeba, approved e0780bc, merged a51dea73); current filtering regressions PASS. |
| DEF-P3-03-01 / F-02 | Invalid Publish ID caused 500, safe 404 expected | Fixed candidate ef3f4a4 after real RED, 21/21 GREEN; independent review pending. |
| DEBT-01 / delivery governance | sprint_3_staging has no enforcing branch protection/ruleset | Open; explicit independent review, exact-SHA CI, merge and post-merge gates required procedurally. main ruleset requires build-test and independent approval, resolved threads, stale approval dismissal. No settings changed. Owner: team; separate authorization for settings. |
| DEBT-02 / maintainability | Repeated role/owner/ID guards require consistent maintenance | Open, low; cross-feature regression added; no broader refactor needed in #91. Owner: team. |
| LIMIT-01 / release | Final deployed version, smoke/persistence and exact identity not yet verified | #92, mandatory; not a claimed pass. |
| LIMIT-02 / final acceptance | Final independent UAT, PDF/video and evidence privacy check not yet verified | #93, mandatory; not a claimed pass. |

No tracked private-key or real .env filename found in base inventory; synthetic credentials used. Dependency audit is point-in-time and does not prove absence of all vulnerabilities. No exhaustive Git history or final submission privacy audit is claimed.

## 5. Three-sprint release history

| Sprint | Delivered scope | Versioned evidence / status |
|---|---|---|
| Sprint 1 | F-01–F-04: login, draft/publish, registration and views | [PR #26](https://github.com/cottonlnwza/TTworkshop/pull/26), main 3f5ec15a1bc2a94d1b16003e1baa531dff4a7256. Lab 6 maintenance PR #65 (4efbcfa). |
| Sprint 2 | F-05–F-07: cancel/re-register, close/reopen/deadline, published edit/capacity | [PR #81](https://github.com/cottonlnwza/TTworkshop/pull/81), main a6210a50e9a63217e0f7413c780eed5218537f9f. D2 PR #82 main b111ffcd114f03effd2175991b23d4f702362c3f; includes early F-08. |
| Lab 7 maintenance | BR-05b / DEC-14 schedule conflicts | [PR #88](https://github.com/cottonlnwza/TTworkshop/pull/88), main c344943bb68591a36eeedd2aba141f7751e9bbf1. Last verified deployed revision 2026-11-25: ttworkshop-00021-civ, 100% traffic, [deploy run 45463913448](https://github.com/cottonlnwza/TTworkshop/actions/runs/45463913448); digest sha256:9a67c3777a1900dc02fcc7f62033ac239f78b7bc9fca1b59e8a4ecb6b8044598. Historical evidence, not today's probe. |
| Sprint 3 | F-08 check-in + F-09 filtering and attendance summary | PR #79 bcac8e76; PR #94 a51dea73; PR #95 staging 7b0e0c559324ffe5bf63ab28e82af18d8b9d76e9. [Post-merge CI](https://github.com/cottonlnwza/TTworkshop/actions/runs/49006466012) PASS, #89/#90 closed and Done. #91 candidate; final main/tag/deploy #92 pending. |

## 6. Two independent Issue/PR chains and TDD references

| Chain | Actual history and evidence |
|---|---|
| Sprint 1 — [Issue #5](https://github.com/cottonlnwza/TTworkshop/issues/5), F-03 | Branch feature/p1-05-f03-discovery-registration → [PR #15](https://github.com/cottonlnwza/TTworkshop/pull/15), Author thananun-7203. [RED/GREEN ledger](p1-05-f03.md): 13 failing integration cases before implementation; final executable f34bcbfa45a9541b9533eda56efbf9af82340594; reviewer cottonlnwza [APPROVE](https://github.com/cottonlnwza/TTworkshop/pull/15#pullrequestreview-5814213834) on 7ca586b218136a6f3f29c3652aa94541ad77a1f6 after REQUEST_CHANGES; merge c6d87c80b8a0887591e80f93f6cbe24897cc07b9; [Author post-merge](https://github.com/cottonlnwza/TTworkshop/issues/5#issuecomment-6724013761) 69/69; released PR #26. |
| Sprint 2 — [Issue #69](https://github.com/cottonlnwza/TTworkshop/issues/69), F-07 | Branch feat/issue69-p2-05-f07-workshop-editing → [PR #77](https://github.com/cottonlnwza/TTworkshop/pull/77), Author thananun-7203; [RED/GREEN ledger](p2-05-f07.md) RED 2aeec75f06cd108833b689bee84feb7695e32e06 (11 failures), GREEN 5c5471862109308856a1a3b741b32a3fa98948b9 (38/38 targeted, 174/174 full); three review findings fixed; Reviewer cottonlnwza APPROVED on 4d6c89a50226b9be93636f76cbc6b8d8791cd86f; merge 07eaf1aae325857218e393924923cf13b3420d34, [CI](https://github.com/cottonlnwza/TTworkshop/actions/runs/45176356640) PASS; released PR #81. |

Both chains preserve independent human-account roles; original dated ledgers distinguish author-local from reviewer/hosted checks. #91 adds its own RED→GREEN audit in section 2. AI assisted file inspection, code/test edits, execution and evidence reconciliation under cottonlnwza; independent teammate review is still required.

## 7. Product definition of done

| Gate | Current status |
|---|---|
| All nine features / accepted rules integrated; no new migration | PASS on staging baseline; #91 scoped fix candidate |
| Current SRS, SDS, inventory, contracts, README and 39/39 traceability | Author completed; independent #91 review pending |
| Real DB/API/Chrome regression, security audit and NFR checks | PASS on exact T (246/246 Vitest; 41/41 Python; build) |
| Defect/debt register and version/review history | Recorded; open limitations disclosed |
| Hosted CI on #91 exact PR head; independent review, staging merge, Author post-merge verification | Pending at ledger creation |
| Final released main and immutable tag, exact-version CI, Cloud Run revision/digest, smoke and persisted behavior | Pending #92 |
| Independent final UAT and retest, final PDF/privacy review, video | Pending #93 |
| Full Product DoD / final submission | NOT DONE; mandatory downstream gates open |

Next actor: thananun-7203 independent reviewer of the #91 PR. No release, deployment, settings change or issue closure is authorized by this evidence.
