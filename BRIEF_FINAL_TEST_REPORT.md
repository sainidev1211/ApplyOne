# ApplyOne final test report — 24 Dec 2026

All checks below were run on the existing updated ApplyOne source, with synthetic fixture users and private loopback services. Actual production accounts, Google service-account writes, real provider API submissions, billing and production deployment were expressly excluded.

| Test | Actual observed result |
|---|---|
| Frontend TypeScript and Vite production build | PASS |
| Backend Nest build and focused agent unit/regression tests | PASS, 120/120 |
| Pricing frontend/backend entitlement parity | PASS, 2/2 |
| Browser-assisted supported form controls | PASS, 9/9 (controlled, no external network) |
| Actual private Mongo + PostgreSQL-compatible PGlite wire schema | PASS |
| Two independent Mongo connections contend for the same worker lease | PASS: one winner, expired holder recoverable, stale release cannot unlock newer holder, manual/scheduled capacity shared. |
| Actual two partial unique Mongo reservation indexes | PASS: same user can't claim same company or job; distinct candidates independent; cancelled claim safely released; uncertainty stays blocking. |
| Canonical alias registry | PASS: same-user known aliases blocked, independent user allowed, historical manual records respected, post-use edits rejected. |
| Verified paid entitlements | PASS: incorrect, test, trial, refunded, expired and wrong-user billing denied. |
| Controlled official-style employer HTTP receiver | PASS: unsupported questions trigger handoff, concurrent same-user submission gets one verified receipt, timeout remains uncertain after reopen. |
| Three synthetic users, actual scheduler | PASS: sequential peak 1, 3 grounded drafts per user; initial dry-run caused zero POSTs. User 1 could not apply twice to Company A; User 2 independently applied; User 3's outcome held uncertain. Database, candidate/admin views and quotas: 2 verified, 1 uncertain. |
| Six-tab projection through actual Mongo/SQL and controlled Sheets writer | PASS: unique nine application rows; all tenant IDs and counts correct; idempotent reconciliation; retry succeeds after forced failure; revocation removes consenting user's rows. |
| Actual background opt-in workflow | PASS: server gate off produced zero sends; changed profile invalidated consent; renewal of exact scope allowed only verified eligible Company B once; verified receipt and quotas agree; revocation succeeds. |
| Terminal application history archival | PASS: intentional interrupted duplicate copy counted once, copy-before-CAS removes only immutable terminal queue records, candidate/admin/Sheets verified counts retained and ledger/claims unchanged. |
| Actual role description/profile/resume changes | PASS: stale prepared drafts denied before external POST, re-preparation refreshes evidence. |
| Actual user/global pause during execution | PASS: revision fencing prevented stale queue writes. |
| Actual IST quota day/month boundary | PASS: expired reservation denied and cancelled; new period enforced. |
| Actual OS SIGKILL process restart | PASS: expired preparation lease recovered; interrupted dispatch remains uncertain without resend; persisted receipt recovered once into dashboard. |
| Sheets reconciliation recovery | PASS: late worker write dirties newer generation, privacy-aware header-only fallback after withdrawal rebuilds remaining consenting users. |
| Actual local PDF parser with synthetic PDF | PASS: bounded worker extracted skills/education/experience evidence, invalid PDF falls back without invented facts (included in 120). |
| Actual HTTP signup/profile/API tenant isolation | PASS: validated profile and preferences, independent user reports, candidate denied admin report/reconcile, free account denied background consent, separate Sheets consent. |
| Actual React AppRoutes with authenticated Nest HTTP fixture (jsdom) | PASS: paid gate, user preferences/history, disabled background consent, application history export control, real plan routing and disabled checkout. |
| Production configuration validator with missing real configuration | PASS expected fail-closed; no network and no secrets printed. |
| Actual existing operations workbook metadata | Six private tabs confirmed; owner-only ACL; timezone updated to India (Google alias Asia/Calcutta). No real rows or provider key written. |

**Release status:** integrated and tested source, not live production activation. The Mac checkout was inspected, but its connection went offline before applying the guarded source overlay. No public repository push, production deployment, live billing, employer submission, actual Google API write, or backup/restore against production databases occurred. A durable host, dedicated private sheet writer, explicit employer-owned API authorization, real billing integration, and approved capacity/monitoring/backup policy must be configured and verified before launch. See IMPLEMENTATION_ACCEPTANCE.md and backend/ops/README.md.
