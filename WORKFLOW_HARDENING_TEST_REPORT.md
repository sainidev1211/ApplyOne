# Workflow hardening acceptance results

Actual isolated cloud verification, 24 December 2026. The same existing ApplyOne source was compiled and tested. Official MongoDB 7.0.50 and genuine PostgreSQL-compatible PGlite wire SQL fixtures ran in a single private loopback process namespace. All fixture processes stopped after tests. Only synthetic applicant accounts/job postings and controlled local provider receiver were used; no live employer, Google, payment or personal-data calls.

| Validation | Result |
|---|---|
| Backend build and focused unit/regression suite | PASS, 114/114 |
| Frontend TypeScript and production build (including admin alias UI) | PASS |
| Ledger unit concurrency, stale orphan claim cleanup, race and quota boundary | 11/11 PASS (included above) |
| Company alias unit and role authorization | 5/5 PASS (included above) |
| Sheets hardening unit tests | 6/6 PASS (included above) |
| Actual compound Mongo indexes, 3 candidate isolation, concurrent claims and cancellation | PASS |
| Actual Mongo + SQL canonical aliases | PASS: explicit alias ID and canonical ID share per-user reservation identity, verified history blocks alias duplicate, independent user can reserve, historical manual alias blocks duplicate, uncertain legacy mapping rejected, persistent registry seal rejects post-use mapping. |
| Actual Mongo paid entitlement | PASS: exact verified current capture; wrong amount/user/plan, trial/expiry/refund/test rejected; free pause/manual preserved. |
| Controlled HTTP provider and actual Mongo | PASS: custom question handoff without POST, concurrent duplicate exactly one received receipt, post-timeout uncertainty persists across reopen, no retry. |
| Actual three-synthetic-user production workflow | PASS: sequential peak 1, 3 grounded drafts per candidate, dry-run no POST, same employer duplicate blocked for same candidate; separate user independent; 2 verified/1 uncertain across user/admin views. |
| Actual job description/resume version mutation | PASS: both old drafts rejected with no provider POST; retry/re-preparation stored fresh evidence hashes. |
| Actual concurrent account/global administrator pause | PASS: held real preparation run at job lookup, pause fenced queue publication, no POST. |
| Actual IST day/month boundary on Mongo | PASS: pre-dispatch reservation from old day refuses dispatch; 17-minute stale cleanup safely cancels; new month/day quota and verified count enforced. |
| Actual OS-process SIGKILL recovery | PASS: killed child process after preparation lease persisted, after controlled POST received but before receipt, and after durable verified receipt but before account projection. Expired fixture lease recovered once; ambiguous POST becomes UNCERTAIN, never resend; durable receipt recovered exactly into account; 2 attempts, 1 verified, 1 uncertain, exactly 2 local POSTs, no duplicate. Test advances only synthetic persisted lease/cooldown/attempt timestamps to avoid long waits; child process was genuinely killed. |
| Actual Sheets Mongo outbox recovery | PASS: late old worker completion/ambiguous write after newer reconciliation marks new dirty generation; revoked row removed; consent-aware header-only fallback after unavailable projection, then rebuilds remaining consenting data. Controlled write boundary, no actual Google request. |
| Actual HTTP profile and role isolation | PASS: real Nest signup, partial profile/preferences persist, validation, no cross-account data, candidate denied admin endpoints, free paid gate. |
| Prior verified authenticated React candidate UI workflow | PASS in preceding production-phase iteration; this hardening frontend build passed. New admin alias UI is compiled against tested real API, not screenshot-tested in this iteration. |

## Production blockers unchanged
No real service account authorization/private workbook transfer, no verified live billing capture integration, no employer authorization or external submission, no production deployment/backup-restore with live data. Database record limits and one-server sequential concurrency remain explicit, fail-closed. User's Mac source/runtime and remote repository preserved untouched; updated source is a cloud working copy ready for a reviewed merge. No guarantee of hiring or employer ATS scoring.

See WORKFLOW_HARDENING_README.md for detailed safety invariants and official provider links; backend/src/agent/COMPANY_IDENTITY.md for alias API and audited migration limits; backend/src/operational-sheets/README.md for retry/withdrawal and provider credential requirements. The source archive contains these reports and all test scripts, not binaries, fixture DBs, raw results, real data, credentials or logs.
