# ApplyOne — production-phase automation implementation and readiness gate

This is a continuation of the existing ApplyOne React/Vite and NestJS platform, not a new website or a deployed replacement. The source baseline is the verified role-specific JD revision; prior Mac checkout and real accounts were not modified while this cloud iteration was developed. Backend new agent, reservation and operational Sheets modules use JavaScript; original Nest controllers/services still include TypeScript source compiled to JavaScript. No credentials, actual data, payments, employer sends or runtime fixtures are included in the source delivery.

## Phase 1: repository audit and acceptance checklist
| Area | Existing working component | Added in this revision / verification |
|---|---|---|
| Candidate/auth | Mongo user/resume models, JWT, email signup/login, Google ID token verification | Optional validated profile facts and saved preference hydration; no empty partial update overwrites; actual isolated HTTP regression |
| Job discovery | SQL/Prisma employers, supported Greenhouse/Lever imports, exact role-specific text, source freshness/reconciliation | Existing verified employer feeds reused, candidate title/role, location and work-type filters, known skill alignment threshold configurable default 70. Unavailable or unknown scores are not treated as matches. |
| Agent | Existing per-candidate persisted lease/retry and evidence retrieval/preparation | Default sequential preparation worker, durable run history, exact plan maximum selections, per-account/global pause, explicit authorized submit gate, actual multi-user acceptance |
| Duplicate prevention / quota | Existing job-key dedup and verified receipt state | Literal unique partial composite Mongo indexes for blocking user+canonical company and user+job claims; per-user CAS quota/ledger, state history and reservation fence before POST. |
| Payments | Verified paid entitlement, test-only Razorpay checkout | Exact plan allowances and monthly consumption verified on server; sandbox/test payments never grant plan access. Real paid checkout is still not enabled. |
| Sheets | Existing separately consented one-tab per-candidate archive | Central operational six-tab projection, separate applicant opt-in, strict owner ACL, service-account JWT, leased durable dirty generation with periodic full reconciliation/retry and literal cells; controlled transport only tested. |
| Dashboards | Existing applicant manual/automation and separate administrator portal | Real quota and run history/status, filters/export, candidate opt-in controls; admin global/per-user pause, safe run, minimum score and Sheets health/retry. |
| Deployment | Existing Docker/CI placeholder with Node20 | Node24 image template, loopback Compose bind, health/readiness, resource caps and real validation workflow. No production deploy or credentials. |

## Phase 2: architecture
```mermaid
flowchart LR
 U[Existing ApplyOne candidate UI] --> A[JWT API + verified consent / subscription]
 AD[Admin portal] --> C[Global and account pause / dry-run / score threshold]
 A --> M[(Mongo: profiles, resumes, preferences, consent)]
 F[Official employer APIs] --> J[Validated official role-specific import]
 J --> SQL[(PostgreSQL: companies, jobs, source leases)]
 M --> W[Backend minute scheduler: one default active preparation]
 SQL --> W
 C --> W
 W --> P[Profile / discovery / matching / exact JD evidence / preparation]
 P --> Q[(Mongo: task history, run lease and retries)]
 Q --> R[Candidate review and explicit live confirmation]
 R --> L[(Ledger CAS: unique user-company and user-job claims / atomic quota)]
 L --> G{Server live opt-in plus admin plus authorized provider?}
 G -- No --> H[Dry run or official handoff]
 G -- Yes --> E[Authorized provider request]
 E --> V{Explicit verified receipt?}
 V -- Yes --> S[Verified submitted]
 V -- Ambiguous --> X[Verification required; no retry]
 S --> L
 X --> L
 L --> D[Applicant & admin counters]
 M --> O[(Durable coalescing projection outbox)]
 Q --> O
 L --> O
 SQL --> O
 O --> B[ACL/consent check, leased reconcile and backoff]
 B --> GS[(Private six-tab Sheets if configured)]
```
Database is authoritative. The operational workbook is a derived view and is never an input authorizing submissions or quotas. One process is configured as the default worker; per-user durable leases prevent duplicate concurrent work, and compound reservation indexes additionally protect actual dispatch, including after a restart. Deploy a single backend worker replica for sequential global processing; multiple replicas require a separate shared concurrency policy before claiming globally sequential behavior. Existing original data stores are reused, no new production database created by this update.

## Phase 3: data and safety invariants
- Mongo collections `application_agent_accounts`, `application_agent_control`, `application_automation_ledgers`, `application_automation_reservations`, `operational_sheets_consents`, `operational_sheets_outbox`; schema fields added to user document, no destructive SQL migration. Existing Prisma schema remains unchanged. The app creates indexes at startup. Review index creation and existing record conflicts in staging before deployment.
- Reservation ledger uses a versioned per-user document for atomic quota and state writes on current standalone Mongo; separate unique partial blocking indexes provide literal database-level claims for company and job. Both claims are created in one indexed insert before dispatch; a matching blocking claim is checked immediately before provider POST. A crash gap fails closed. Confirmed/uncertain rows remain blocking; only conclusively unsuccessful or cancelled before dispatch can be released. Existing manually reported history is conservatively treated as duplicate risk, not verified submission. Stable company IDs from authoritative SQL plus normalized name and canonical employer URL are used. Maintain actual employer alias mapping in company master data for aliases that share neither known ID nor name; no inferred corporate ownership from ATS hostname.
- The current ledger has a hard **2,000 reservation record lifetime cap per user** (fails closed with operator-visible denial); bounded agent task history 200 and recent run history 30. Production longevity requires archive/migrate to a transactional append-only indexed ledger (replica-set Mongo or PostgreSQL transactions) before hitting limits. Never clear confirmed or uncertain claims to bypass capacity. Current cap is an honest architectural limit, not silent pruning.
- Plans: ₹299 Professional = 10 daily matches / 60 monthly application attempts; ₹399 Premium = 15/100; ₹499 Elite = 25/150. Monthly and daily submission quotas are charged at irrevocable dispatch (not approval, dry-run, or form opening); verified successes counted separately. Default safety cap 5 actual attempts/day, configurable via environment. Daily match count is separate. All usage follows configured Asia/Kolkata by default. Changing timezone after reservations is conservative fail-closed for existing ledger; migrate/reconcile explicitly before changing. No invented credits deduction beyond these bounded automation quotas.
- Minimum match score configurable 0–100, default 70. This is confirmed skill alignment to the actual JD, with hard role/location/employment/work-mode checks, not a guaranteed employer eligibility/ATS decision. Education, salary, experience and work authorization require genuine structured employer requirements and candidate review; no invention or guessed eligibility. Career facts are stored only when supplied. No opaque trained-model guarantee.
- Existing states are maintained for backward compatibility: QUEUED/PREPARING (run stages), READY_FOR_REVIEW/HANDOFF_REQUIRED/NEEDS_ATTENTION, SUBMITTING, VERIFIED_SUBMITTED, UNCERTAIN (verification required), CANCELLED, USER_REPORTED. The ledger separately records reservation, dispatch, conclusively failed, uncertain and verified state transitions with timestamps. Queue and daily reports distinguish verified vs self-reported. A stale dispatch becomes uncertain, never blindly retried. Direct reconciliation to verified requires actual confirmed provider evidence; no administrator arbitrary “mark verified” tool. Provider-specific readback/receipt recovery and recruiter response integrations remain credential-dependent.
- Server flag `AGENT_ALLOW_LIVE_SUBMISSIONS=false` defaults to dry-run even if stale admin config is armed; only a verified enabled server, admin control, active paid subscription, explicit candidate consent and individual approval, current official job source, confirmed profile/resume, authorized Greenhouse credentials and successful pre-dispatch reservation may authorize a request. Unsupported forms, CAPTCHA, assessments, sensitive or custom questions stop for candidate action. Existing approved form assist remains, not a bot bypass. No generalized employer email sender or unsupported API integration.

## Phase 4: private Sheets
See `backend/src/operational-sheets/README.md` for precise configuration and schema. The six requested tabs remain private. Configure a dedicated Google Cloud service account with Sheets and Drive metadata read permission, share the designated workbook only with its exact owner and that one service account as writer. Verify the owner and exact ACL before each update. Never configure domain-wide delegation, public links, actual private keys in source, or use a connected user's browser credentials as server credentials. The workbook ID, owner and service-account identity are runtime environment settings; no actual owner ID is embedded. Candidate separate opt-in explains the personal data sent, revocation excludes it and schedules removal on next successful reconcile. Sheet locale does not determine application day keys: ISO timestamps and server timezone do. The six-tab projection uses literal cell values, verified statuses only, bounded full replacement with stable IDs, no duplicate append, and durable coalescing dirty generation/backoff. A provider failure does not erase authoritative records. The actual owner-only worksheet stays empty until separately authorized real service-account configuration.

## Phase 5: staging/deployment instructions, not a deployment
1. Preserve the old repo and original Mac checkout; review the sanitized source diff and remove exposed historical uploads/rotate any exposed credentials only with owner-approved separate cleanup. Do not publish this archive over a divergent checkout without a merge.
2. Use Node 24, install exact lockfiles, generate client with staging SQL connection, review schema/index setup using staging databases only. Run `npm ci --ignore-scripts` at root and backend, `cd backend && npm run prisma:generate && npm run test:agent`, root `npm run build` and pricing/browser-assist tests. Native package support may differ by OS. For real fixture test see below.
3. Provision durable private managed MongoDB and PostgreSQL with encrypted storage/backups, TLS/auth and least-privilege separate service accounts; no external database ports. Set only environment secrets from secret manager; see `.env.example`. Use persistent database volumes, not browser/local laptop storage. Do not use PGlite fixtures as production.
4. Existing backend/Dockerfile and compose template use Node24, restart policy, liveness and readiness routes, loopback bind, resource limits. Use a validated HTTPS reverse proxy and existing applicant/admin frontend routing. Keep one worker instance until a cross-instance concurrency policy is validated. Docker container build/deployment not performed in cloud because no Docker daemon.
5. Keep real payments disabled and server live-submit flag false. Configure production payment verification, country eligibility and actual employer-owned authorization; test sandbox and staging with real credentials only when expressly authorized. Google OAuth origins must be revalidated for deployed domains; preserve existing owner config.
6. Set up private Sheets service account and explicit candidate consent, test in separate disposable private workbook first. Validate role controls, outbox retries and consent removal. Confirm successful real connection only after authorized configuration.
7. Set monitoring for readiness, lease expiration, retries, uncertain submissions, quota caps and sheet status. Existing admin control can pause globally and individually; queue manual runs never submits. Schedule encrypted database-native backups (Mongo export/replica-consistent snapshot and PostgreSQL pg_dump/snapshot), retain under approved access policy, and test restores into isolated staging prior to enabling traffic. Configure provider alerts and restart health checks in hosting platform.
8. Owner review open gaps/caps, legal/privacy and policy requirements before deployment. Do not activate real submissions until provider credentials, candidate consent, quotas, ACL, backup/restore, logs, staging tests and payment verification are approved. No public push/deploy has happened.

## Acceptance runner
From this exact working copy:
```bash
cd backend
APPLYONE_TEST_MONGOD=/absolute/path/to/official/mongod bash scripts/run-production-workflow-test.sh
```
Official Mongo server and PGlite wire database run loopback in fresh fixture directories only; runner refuses occupied test ports and sets random JWT. No external employer requests (controlled loopback HTTP receiver), live payment, Google authentication or Google network call. Real Mongo tests create/drop only random synthetic fixture namespaces; fixture data and downloaded binary are excluded from source. The real three-user scheduler test verifies sequential peak 1, distinct independent company submission, same-user company duplicate rejection, verified/uncertain exact receipt counters, retries and consent, and six-tab controlled Sheets write boundary. For profile/HTTP only set `WORKFLOW_PROFILE_ONLY=true`. Full suite includes backend's 103 focused tests, plus pricing and browser-assist tests. Test results reported separately below; this is staging evidence, not a production activation or employer result.
