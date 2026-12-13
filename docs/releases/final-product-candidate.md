# Final product release — P3-04 / Issue #92

**Candidate status, 13 December 2026 ICT.** Author and GCP operator: cottonlnwza; independent Reviewer, main merger and production Approver: thananun-7203. [Issue #92](https://github.com/cottonlnwza/TTworkshop/issues/92). The candidate integrates the accepted F-01–F-09 and Lab 7 BR-05b scope, without changing code, tests, migrations, dependency locks or delivery configuration relative to accepted staging. Main merge, tag creation, deployment, production writes and final UAT are not claimed.

## Exact version chain

| Milestone | Version / evidence |
|---|---|
| Previous accepted main and canonical policy | c344943bb68591a36eeedd2aba141f7751e9bbf1, [PR #88](https://github.com/cottonlnwza/TTworkshop/pull/88) |
| F-09 filtering | a51dea73dece628538af1eaa3bd5d67e98467145, PR #94 / #89 Done |
| F-09 attendance and NFR | 7b0e0c559324ffe5bf63ab28e82af18d8b9d76e9, PR #95 / #90 Done |
| Final reconciliation and security fix | 7aae5104750b8f33b87da08d6412b514abbd5464, [PR #96](https://github.com/cottonlnwza/TTworkshop/pull/96), [#91 Author closeout](https://github.com/cottonlnwza/TTworkshop/issues/91#issuecomment-7667034946); #91 CLOSED / Done |
| Accepted source | sprint_3_staging@7aae5104750b8f33b87da08d6412b514abbd5464; previous main is its ancestor; [exact staging CI](https://github.com/cottonlnwza/TTworkshop/actions/runs/49020008056) SUCCESS |
| Release candidate | release/issue92-final-main; exact PR HEAD and CI recorded on PR; only this manifest and README status overlay differ from accepted staging |
| Final main commit / immutable tag | Pending independent approved main merge, post-merge CI and separately authorized annotated tag; proposed v1.0.0-final |
| Production release / durable read-back | Pending exact-SHA workflow dispatch, independent environment approval, successful migration/image/revision/smoke and persistence verification |
| Independent final UAT, PDF and video | Issue #93; pending final version |

The [SRS](../srs.md), [SDS](../system-sds.md), [feature inventory](../features.md), [feature contracts](../contracts/README.md), [39-requirement matrix](../traceability.md) and [QA ledger](../evidence/p3-03-final-baseline.md) retain their historical staging verification references. The final assessment must use exact final main evidence, not merely the candidate tests. No normative requirements or AC/STS are changed.

## Author regression on accepted source

ComGu Core macOS; Node 25.8.0, npm 11.11.0, native PostgreSQL 15.15 on loopback with dedicated ttworkshop_test and ttworkshop_seed_test, actual headless Chrome, timezone Asia/Bangkok. No production credentials or production database accessed by the test suite.

| Command / check | Observed result on 7aae5104750b8f33b87da08d6412b514abbd5464 |
|---|---|
| npm ci --no-audit --no-fund | 229 packages installed |
| npm run build | PASS, TypeScript + Vite, 20 modules |
| npm test -- --reporter=verbose | 39/39 files; 246/246 passed, 0 failed, 0 skipped; 58.52 seconds |
| python3 -m unittest discover -s tests -p 'test_*.py' -q | 41/41 PASS |
| Security audit | 21/21 PASS as part of suite |
| NFR-04 | 100 seeded workshops, 10 concurrent GETs; p95 13.59 ms unfiltered, 4.89 ms filtered; target <= 3000 ms |
| NFR-05 | STS-F09-09 real Chrome at 375x812 and 1280x800 PASS |
| No migration/runtime/deploy change versus previous main | migrations 001–005, Dockerfile, lockfile, deploy scripts and deploy-main.yml identical |

Hosted CI must test the actual release PR HEAD, then the actual final main SHA after merge. Local regression is not final release CI or production performance evidence.

## Read-only production preflight, 13 December 2026 ICT

- GitHub main active ruleset requires one independent approval, last-push approval, resolved threads, stale review dismissal and strict build-test. Production environment is restricted to main with required reviewer thananun-7203 and prevent_self_review enabled. PRODUCTION_ENV_PROTECTED=true; GCP_WIF_PROVIDER and GCP_DEPLOYER_SA secret names exist; values not accessed.
- Cloud Run service ttworkshop (asia-southeast1, cpe334-ttworkshop) Ready at ttworkshop-00021-civ with 100% traffic; runtime and migration job service accounts match the dedicated identities expected by deploy-main.yml. Image digest sha256:9a67c3777a1900dc02fcc7f62033ac239f78b7bc9fca1b59e8a4ecb6b8044598, matching previous Lab 7 deployment. URL https://ttworkshop-xue6vtucgq-as.a.run.app.
- First /health request timed out at 10 seconds; retry with 60-second limit returned HTTP 200. This preflight is on the previous release, not proof of final product availability.
- Cloud SQL ttworkshop-pg RUNNABLE, automated backups enabled; latest observed successful automatic backup ID 1797084000000, completed 2026-12-12T16:14:10.358Z. PITR/restore not independently demonstrated. No new migration required; existing migration job still runs idempotently. Confirm backup/recovery readiness again immediately before deployment; do not change IAM, DB settings or backups without separate authorization.
- No remote tags observed. Main ruleset applies to branches; no technical immutable-tag ruleset observed. Treat final tag as append-only: never force-update/delete it; verify remote dereferenced commit. Any settings change needs separate authorization.

## Release gates and execution plan

1. Independently review the release PR (exact HEAD, base, diff, accepted staging tree, six axes, required hosted build-test, unresolved findings, main ruleset). Only independently authorized teammate thananun-7203 may merge. Record exact resulting main SHA and tree equality with reviewed HEAD; require post-merge build-test success on that SHA.
2. Under separate authorization create an annotated v1.0.0-final tag on that exact main commit, push without force, verify remote dereferenced tag equals main SHA. Do not tag a candidate or stale main. The tag name is proposed; do not overwrite any existing tag.
3. Before the rollout, obtain authorized synthetic account access privately and read or create only clearly labeled synthetic workshop/registration evidence on the previous serving revision as appropriate. Record stable IDs, timestamps and roles via authorized API views; do not log session tokens, passwords, personal data or production DB URIs. Use a fresh login for the after-deploy read.
4. Under explicit operator approval of reviewed migration, backup, cost and traffic commands, dispatch the existing gated workflow:

       gh workflow run deploy-main.yml --ref main -f expected_main_sha=<FINAL_MAIN_SHA> -f operator_approved_migration_and_traffic=true

   Independent production environment approval by thananun-7203 is mandatory. Verify run bound to exact main SHA and inspect successful migration execution, Artifact Registry image digest, zero-traffic Ready candidate, pre-promotion read-only smoke, 100% production routing and post-promotion read-only smoke. On failure stop; do not automatically reroute or bypass the gate.
5. Verify public /health (200 JSON status ok) and root HTML, exact artifact digest and Ready revision with 100% traffic. Read back the same saved synthetic IDs and registration state through the new revision, proving durability across the actual release redeployment (not just browser reload). Also verify newly deployed final-version synthetic journeys, including F-09 summary/filtering, with read-back of committed data. If additional restart/redeploy is necessary for the course gate, obtain separate authorization for the same reviewed image/digest and repeat version/read-back checks; do not replace the tag or change assessed source. Retain expected/actual status and safe identifiers, timestamp, version, before/after revision and evidence. Independent final UAT remains #93.
6. Record final commit/tag, exact CI count/measurement, run URL, migration job execution, image digest, revision, traffic, smoke and durability in original Issue #92 and final PDF evidence. Keep the repository and service available for grading. Rollback, if necessary, requires explicit authorization and current read-back of previous Ready revision; do not destroy Cloud SQL, backup or grading records.

## Completion matrix

| Gate | Candidate status | Owner |
|---|---|---|
| Accepted staging and #91 dependency | VERIFIED | Author |
| Local integrated regression | PASS | Author |
| Main release PR exact HEAD CI / review | Pending PR evidence | Author / independent Reviewer |
| Independent authorized main merge and final-SHA CI | Pending | Independent teammate / Author |
| Immutable final tag | Pending separate authorization | Author |
| Gated Cloud Run deploy and durable read-back | Pending separate operator authorization and production approval | Author / independent approver |
| Final product acceptance and submission | Pending #93 | Both teammates |

Do not close #92 until all its own gates pass and Kanban is read back Done under completion authority. Preserve the existing release evidence and never silently substitute a different version for grading.
