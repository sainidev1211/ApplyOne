# Final test report — ApplyOne production-phase workflow

Scope: same existing ApplyOne source, updated on an isolated cloud computer. No actual users, actual employer submissions, production payments, Google credentials, public deployment or real workbook row transfers used. The owner-only six-tab spreadsheet is the configured target for later authorized setup, not the test transport.

## Verified failures fixed during implementation
- Corrected prior Mongoose schema gaps where validated experience/location/work-authorization/notice fields were not persisted.
- Corrected actual HTTP partial PATCH error: class-transformer emits unspecified fields as undefined; applying those to Mongo previously cleared required full name. The new patch preserves unspecified fields and validated explicit facts.
- Corrected preferences retrieval returning defaults despite saved values, and made unknown visa requirement explicitly unknown.
- Added DB-enforced reservation indexes plus CAS quota. Existing same-role URL-only prevention was insufficient for different roles at the same company.
- Kept candidate review and verified receipt requirements, added server live opt-in default false beyond administrator and candidate confirmation.
- Default worker now sequential, persisted retry and failure recovery; no optimistic success on timeout.
- Central operational sheets separate opt-in, strict ACL, durable retry and idempotent snapshots.

## Actual execution
| Check | Outcome |
|---|---|
| Backend build | PASS — Node24, Nest compile, Prisma client generated from schema |
| Frontend production build / TypeScript | PASS |
| Focused backend regression suite | **103/103 PASS** |
| Pricing parity | **2/2 PASS** — frontend/backend caps agree |
| Browser-assisted forms | **9/9 PASS** — controlled fields, explicit approval, expiry and unsafe URL guard |
| Literal Mongo unique indexes | PASS — isolated actual MongoDB 7.0.50 (official package SHA verified); direct duplicate insert rejected, same employer independently reserved per user, concurrent transition exactly once |
| Paid entitlement | PASS actual Mongo — verified capture only; expired, invalid/test/refund/wrong user/wrong amount denied |
| Controlled employer submission verification | PASS actual Mongo + loopback HTTP receiver — custom question handoff with no POST, concurrent verified receipt once, timeout uncertain, cannot resend after reopen |
| Mandatory actual multi-user workflow | PASS actual Mongo and real isolated PostgreSQL-compatible PGlite wire SQL schema, three synthetic users; actual AgentService scheduler processed one at a time (peak=1), grounded evidence and 3 drafts/user; dry-run 0 POST; same-company different-role blocked for user1, user2 independently verified same company, user3 timeout held uncertain. Real persisted counts: 2 verified, 1 uncertain, 3 attempts; per-user usage and admin totals agree; admin pause and candidate consent withdrawal block new work. |
| Six-tab operational Sheets projection | PASS actual Mongo/SQL -> controlled write boundary; correct 3 user IDs, 9 unique application keys, verified statuses distinguished from uncertain, stable keys after reconciliation; forced sync failure durable retry then recovery; explicit withdrawal excludes user's rows; no external Google call. |
| Sheets service-account / API contract | **5/5 PASS** (included in backend 103) — controlled fake API, exact sheet schema and private ACL, literal cell values, revoked consent blocks, admin-only route validation. Real Google credentials and write remain unconfigured. |
| HTTP signup/profile update | PASS actual running Nest API + isolated Mongo/SQL — private synthetic signup, saved education/qualifications/skills/experience/notice period/authorization and salary/industry preferences, partial patch, tenant isolation, candidate admin endpoint denied, free paid-gate denied; no real identity, email or Google login. |
| Authenticated React entrypoint | PASS actual AppRoutes/jsdom + isolated authenticated HTTP backend. Free user sees real plans/usage/history, paid activation disabled, valid enable request 403, free pause/preferences, navigates plan and billing, purchase disabled. |
| Database readiness | PASS actual /health/ready before HTTP tests; both Mongo and SQL checks healthy. |

Final evidence: source and tests are included. The actual isolated test runner brings up fresh localhost-only databases in one process namespace, runs the three-user workflow and loopback receiver, and stops its own processes. The official Mongo 8 package was not compatible with this sandbox's CPU topology; official Mongo 7 worked with a TCP-only diagnostic-disabled test config. The binary, fixture account data and database files are excluded from delivery. PGlite is a genuine PostgreSQL-compatible local SQL engine for fixture testing, not a production database recommendation.

Not verified / not activated: production deployment/container build, real Google Sheets writer credentials or transfer, real Razorpay checkout/capture, external employer posting API authorization or real application, actual production traffic and backup/restore. Current product supports permitted Greenhouse/Lever discovery, controlled review/form-assist, eligible configured Greenhouse submission, and durable readback from recorded provider evidence. Other providers, automatic recruiter responses, independent uncertain-receipt reconciliation, full arbitrary form automation, employer payroll/experience eligibility enrichment, unbounded ledger growth and cross-replica global worker limit require additional authorized setup or capacity design. No guarantee of hiring, employer ATS scoring or provider acceptance.
