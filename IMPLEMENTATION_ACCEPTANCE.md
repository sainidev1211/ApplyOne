# ApplyOne | Production automation brief implementation and acceptance

This is the existing ApplyOne React/Vite + NestJS project, not a new product. The latest local optimized checkout and the hardened source were compared before these changes: 403 identical source files, 33 prior hardened differences, zero local-only source files in the inspected manifests. Any local file changed after that comparison must be preserved; use the guarded overlay manifest rather than overwriting a checkout wholesale.

## Architecture

    Existing candidate dashboard / admin portal
                     | JWT API and role guards
    Mongo profiles + verified subscriptions + consent --+
                                                      |
    Greenhouse / Lever discovery --> PostgreSQL jobs -+--> Mongo-fenced shared sequential worker
                                                          |
                                                   profile / resume evidence
                                                   matching / preparation
                                                          |
                                                persisted candidate queue
                                                          |
                                                 authorization + review
                                                          |
                                             atomic quotas + unique claims
                                                          |
                                  dry-run / authorized Greenhouse provider
                                                          |
                                 verified receipt OR held uncertainty
                                                          |
                                   ledger + terminal history archive
                                                          |
             candidate + admin reports <-- durable authoritative data --> six-tab private Sheets outbox

The database is authoritative; spreadsheet edits never authorize submissions or quotas.

## Checklist against the supplied 15 phases

| Phase | Implementation and evidence | Remaining requirement or gate |
|---|---|---|
| 1. Existing code inspection | Compared actual Mac source hash manifest, existing React, Nest, Mongo/SQL, auth, subscriptions, dashboards, imports, agent modules; preserved branding/paths. Prior repository and phase evidence in PROJECT_CONTEXT.md, PRODUCTION_WORKFLOW_README.md and WORKFLOW_HARDENING_README.md. | Live production owner and deploy environment not authenticated/verified. |
| 2. Profile and sync | Existing registration, validated profile and preference persistence, secure active resume, paid entitlement and separate automation consent. Profile updates dirty authoritative outbox. Database and admin are authoritative; consenting candidates appear in the operational workspace; eligible accounts enter the persisted due queue. HTTP tenant/profile tests. | Sheets sharing is separate explicit consent, never automatic PII export for every signup. Real Google writer remains unconfigured. |
| 3. Six-sheet workbook | Actual owner-only six-tab workbook exists with requested headers, verified again; timezone updated to Asia/Kolkata (Google renders alias Asia/Calcutta). Official service-account API, exact header/ACL checks, idempotent literal cells, durable dirty generations, retry, stale-write and withdrawal repair. Actual DB projection tested at controlled writer boundary. | Actual Google service account authentication/write requires dedicated account, exact private ACL and approved credentials. No real personal data copied. |
| 4. Orchestrator | Nest minute tick, durable scheduled account queue, retry/cooldown, account revisions, fixed atomic global Mongo worker lease, expiring fencing, persistent history, admin-selected 15–1440 minute run interval, IST default quota clock. Two independent Mongo connections test shared concurrency. | Production host must keep process running, database clocks synchronized. Changing quota timezone requires audited migration. |
| 5. Agents | Existing modules + local PDF extraction and confirmed profile; public authorized Greenhouse/Lever discovery (no fake listings); role/location/type gates, known skill alignment + verified education/experience/pay/sponsorship/industry criteria, explicit reject decisions; canonical company registry and compound duplicate claims; grounded summary/cover letter and manual review; approved form assist/authorized Greenhouse submission; exact receipt or uncertainty; durable reporting. New optional background scope is profile/resume-bound, employer-source-evidence-complete, server-gated and permits only name/email/phone/active resume, no extra fields. | Other providers/email submissions, automated arbitrary websites and recruiter reply verification need separate documented integrations. Unverified employer requirements stay review-only. Local PDF extraction best-effort; other formats need review or existing ATS flow. No external AI receives applicant material. |
| 6. Plans | Exact backend prices and caps: Professional 299/10 matches/60 monthly attempts; Premium 399/15/100; Elite 499/25/150; separate daily dispatch cap (5 default); verified capture only, atomic quota debits, withdrawal, user/admin pause, expired plans. Cross-period reservation rejected. | Actual paid billing capture and refund flow must be authorized and verified in production; test mode cannot grant paid entitlements. |
| 7. User UI | Existing automation dashboard, statuses, confirmed quota and run health, job review, filters, history and export. New reports include status history, position, company, URL, date, method, location/type, score, verified receipt and resume version. Explicit optional background authorization and withdrawal; app routes scoped to JWT candidate. | Replacement of active resume/profile requires renewed background consent; unknown evidence stays manual. |
| 8. Admin UI | Existing admin management plus current global worker, due/retry status, per-user pause/prepare, configurable interval/threshold, canonical identity, private Sheets health/retry, audited eligibility verification tied to exact JD, candidate report/JSON export with quota/run logs, reconciliation of durable receipts. | Arbitrary receipt assertions cannot be marked verified; employer-authorized readback integrations must be provided. Admin automation candidate listing is bounded; existing admin directory remains available. |
| 9. Lifecycle | Internal compatible states retained; canonical reports distinguish matched, preparing/review, reserved, submitting, submitted, failed, verification required, cancelled and user-reported. Matching run decisions record skipped duplicates/ineligible/expiry; ledger transition histories carry timestamps. Manual recruiter status labeled user-reported rather than independently verified. | Full independent recruiter-response polling from employer/authorized mailbox not connected; no invented responses. |
| 10. APIs | Existing agent and admin controllers plus report, background consent, per-user admin report/reconcile and per-job eligibility; explicit JWT roles; current listing, CAS, paid and consent checks. Existing app validation/rate limits. HTTP tenant/RBAC tests. | Actual third-party credentials and endpoints require real authorized staging test. |
| 11. Data model | Existing Mongo user + Prisma SQL job/company. Mongo collections for accounts, controls, workers, canonical aliases, ledger, unique blocking claims, terminal history, outbox and consents. Startup indexes, no destructive migration. Copy-before-CAS archive of immutable verified/uncertain tasks retains ledger claims, counts and reports. | Per-user 2,000-ledger safety cap and 200 active/manual task bound remain explicit. For unbounded lifetime growth, audited transactional append-only migration with preserved canonical claims and quotas required; do not delete confirmed or uncertain claims. Sheet projection has configured capacity limits and fails closed instead of hiding rows. |
| 12. Security | Server env placeholders; credential-like Mongo URI removed from example; real/live flags off by default. Resume raw bytes private; extracted snippets only candidate review; no private resume links or secrets in Sheet; exact owner/writer ACL; literal sheet cells; source sanitized. | Review and rotate any historically used real credentials from old example/history. Configure approved secret storage, TLS, production privacy/consent policies. |
| 13. Testing | Frontend/back-end builds and focused tests; real isolated Mongo and genuine PostgreSQL-compatible PGlite wire fixture, three synthetic candidates, same-company different-role prevention, separate-user independence, verified/uncertain receipt counts, mock-only provider/Sheets transport, actual process SIGKILL and crash recovery, RBAC and HTTP profile routes. Additional background scope, admin verification, resume parser and archive tests. | No live employers, real paid capture or actual Google sync tested. See final test report. |
| 14. Deployment | Existing Dockerfile/Compose restart + health checks; added secret-redacting config gate, documented private managed database/health alert/backup restore/release steps in backend/ops/README.md. | Actual durable host, approved database accounts, backups/restores, monitoring, production staging verification and payment/provider authorization remain external gates. No fake deployment claim. |
| 15. Deliverables | Full sanitized source, phased acceptance/checklists, architecture diagram, env example, tests, setup instructions and Google integration documentation. | Production activation remains pending until gates above actually satisfied. |

## Required external setup (do not send secret values over chat)
- Existing private operations spreadsheet supplied to the owner in chat. Use a dedicated service account with Sheets plus Drive file metadata permission, shared only on the designated workbook. See backend/src/operational-sheets/README.md.
- Approved persistent backend hosting, current production frontend origin and staging MongoDB/PostgreSQL, with backup/restore proof. See backend/ops/README.md.
- Real authorized payment capture/refunds and employer-owned Greenhouse board key(s). Lever discovery stays read-only; unknown/custom application fields remain human review. No mass email or access restriction bypass.
- Keep AGENT_ALLOW_LIVE_SUBMISSIONS=false and AGENT_ALLOW_BACKGROUND_SUBMISSIONS=false until appropriate external integrations and consent are actually verified. Never use the source archive as proof of production activation.
