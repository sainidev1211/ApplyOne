# ApplyOne — real application workflow, source refresh and form assistant

This **isolated cloud reconstruction** is an updated source-only version of the previously verified real ApplyOne package. It is not a deployment and has not overwritten or restarted the disconnected Mac checkout. On the Mac preserve and compare its latest local changes before merging. Never copy the entire checkout over existing uncommitted work. Do not import local databases, credentials or uploaded résumés into a source archive.

## Applicant and admin

See LOCAL_REAL_README.md to start the existing two loopback-only portals (candidate http://localhost:3000/, admin http://localhost:3001/portal-access/login, API http://localhost:3002/health) with a dedicated local Mongo and PostgreSQL-compatible PGlite store. Use the additive `npx prisma db push` against the isolated local database, not production (no data-loss flags). Existing Google/Drive/Sheets/Razorpay test-only integrations remain disabled unless explicitly configured by their authorized owner. Login and signup remain free.

### Current official employer source feed

- Admin manages legitimate official Greenhouse/Lever board URLs. The service only issues fixed official public GETs with no applicant credentials or data. Source reads are limited to bounded complete snapshots (reject malformed, partial, foreign-board or duplicate IDs), each source has a leased, fenced refresh transaction and durable run log. New rows dedup by stable identity; update and reopen matching rows; close a missing row only after a complete successful board refresh with the same ownership. Failure does not close listings.
- Scheduler checks due sources every minute, up to three per tick. Refresh is normally every 6 hours; manual trigger has a 10-minute minimum cooldown and failure backoff 10 minutes–6 hours. Candidate feed shows last successful refresh, next scheduled refresh and stale/error counts. A source older than 36 hours is hidden from fresh browsing and agent matching until a complete refresh. The feed is not worldwide coverage.
- An optional local admin script `node scripts/import-vetted-local-boards.cjs --scheduler-only` configures vetted public examples (Drivetrain, Wayground, Merkle Science, Woven by Toyota). Their actual official postings were checked when selecting examples; the script does not claim any later opening is available until fetch succeeds. This cloud source version does not contain imported rows. Without the flag it requests an immediate read-only import, still subject to cooldown.
- Candidate browse filters: role/keywords, location, type, company, industry, work mode. Public directory uses actual fresh source rows only; manual link opens vetted employer posting. Clicking does not create an application or claim acceptance.

### Manual and agent application records

- Explicit candidate-confirmed manual log supports a selected official job or external entry (company/title, optional approved ATS link), actual application date, optional private notes and confirmation reference. All are unverified user reports, never official receipts. Duplicate or concurrent reports for the same posting are idempotent, and cannot overwrite an uncertain, in-progress or verified API record.
- Dashboard has distinct verified/agent/manual/user-reported counters; filters, timestamps, candidate-reported progress (submitted, interview, offer, rejected, withdrawn), timeline and next action. Optional separately consented private Google Sheets archive adds method/progress/application date without notes or references. No provider credential or real Sheet operation performed in test.
- Agent run persists lease start, validated profile/consent, fresh-source selection, retrieval, evidence ranking, draft preparation and durable queue stages plus run status/counts/next scheduled time. It uses sparse TF-IDF retrieval and only confirmed facts to prepare a draft. Match score is evidence overlap, not employer ATS or a hiring prediction. Missing profile fields stop preparation for review. On uncertain send, never re-dispatch. Employer API submission requires employer-authorized board key, explicit applicant review and verified matching identity/current resume. Unsupported fields/forms require human handoff.

### Optional career-page form assist

From a ready/handoff task, confirm first and last name, opt in for this application, review the exact basic profile values and current résumé filename, and explicitly export/copy a 10-minute packet. The authenticated backend checks the candidate owns the task, the source and listing are still current, and profile/name/resume match. Greenhouse public question metadata may be read without PII. Lever requires visible-page inspection. Unknown personal/custom questions and consent remain for the candidate.

The separate **browser-assist/** Manifest V3 source requires user-authorized manual unpacked installation; see its README. It uses activeTab/scripting only (no persistent host permissions, no background agent/network/storage), verifies exact Greenhouse/Lever posting and visible recognized fields, displays values for review, and fills only explicitly approved fields. It refuses ambiguous forms, changed or populated values, password/login fields, hidden/custom questions, assessments, CAPTCHA and unknown hosts. Candidate manually selects/uploads the résumé and reviews any employer terms; extension never clicks Submit, never sends credentials or manufactures a receipt. Real employer pages may change; unsupported forms remain a manual handoff. No extension installation/live employer autofill or submission occurred.

## Validation and limits

Verified in this isolated cloud checkout: actual frontend/backend builds, focused backend API/unit tests, pricing, browser-assist model tests, actual locally served fictional form in a DOM test runtime (layout shim, not Chrome), and isolated actual PGlite/PostgreSQL schema/transaction tests with controlled local HTTP employer board receiver (dedup, close/reopen, failures preserve data and backoff, live search filters). The real Nest production minute cron also fired automatically (without manually invoking the agent), performing SQL retrieval, evidence/draft/queue stages, explicit Lever packet export, then manual self-report/dedup in a clearly simulated Mongo CAS store. No actual employer data or personal information was sent or stored in testing. Browser download was refused by cloud CDN; installed Chromium wrapper lacks executable. Official Mongo 8.x/7.x test binaries were attempted but cloud sandbox CPU topology and filesystem denial prevent genuine mongod start. Thus fresh actual Mongo integration, real browser extension compatibility, live Google/Drive/Sheets/payment and authorized employer submit remain to be run on the reconnected Mac. The previous real Mac version was separately verified with actual local Mongo+PGlite and no external applications. Do not assert this new version is running on Mac until verified.

Useful tests (in the new source, not automatically connecting to real DB):
```sh
npm run test:browser-assist
npm run test:pricing
cd backend && npm run test:agent
```
- `backend/scripts/test-refresh-sql.cjs` — actual SQL + controlled HTTP receiver; run only against a newly initialized loopback isolated PGlite dev DB. No PII.
- `backend/scripts/test-agent-scheduler-sql-fixture.cjs` — real scheduled Nest cron + real SQL controlled source + explicitly simulated Mongo CAS store, not evidence of production Mongo. Run after test-refresh-sql on the same isolated test DB.
- `backend/scripts/test-agent-mongo.cjs` — real isolated Mongo + controlled HTTP employer receiver and no duplicate/uncertain resend; execute on Mac after reconnect, not yet verified in new cloud due to unavailable Mongo.
- `scripts/smoke-real-local.cjs` — actual local signup, role boundaries, profile/ATS and manual records; `scripts/smoke-pipeline-local.cjs` waits due scheduler and checks real fresh job preparation/form-assist for a synthetic candidate; run after local DB and real source configuration.
- `browser-assist/fixture-dom.test.cjs` — optional actual served synthetic HTML DOM test using separately installed jsdom, no external provider; start `node browser-assist/fixture-server.cjs` and supply JSDOM_MODULE to test-only package.
