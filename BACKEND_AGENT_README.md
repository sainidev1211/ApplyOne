# ApplyOne independent backend automation agent

This is a separate background service, not a new page or a website button. The existing 104 frontend source files remain byte-for-byte unchanged in this revision.

## How it works

1. Start the persistent Node process, independently of the HTTP API and browser.
2. The agent acquires a durable Mongo cycle lease and records heartbeat/status; a second worker cannot take over until the lease expires. The per-candidate Mongo lease and independent canonical-company/job unique claims also prevent duplicate execution and dispatch.
3. It refreshes due official job sources, retrieves the next eligible saved candidate profile and preferences, checks verified subscription and candidate consent, applies quota, prepares evidence, and works through users individually.
4. For an eligible candidate with explicit recorded background data-sharing authorization and verified employer eligibility, an employer-authorized Greenhouse integration can submit the supported basic fields and exact active resume. Missing consent/access/facts/custom questions or assessments stay in the review queue. A verified receipt is saved; an ambiguous outcome is held, never re-sent blindly.
5. The agent saves results to the existing application database/history and durable operational Sheets outbox. Existing candidate/admin routes display the same state when reopened; the spreadsheet is a derived private workspace, not a source of authorization.
6. The worker records cycle phase outcomes (DISCOVERY, APPLICATIONS, REPORTING), timestamps, heartbeat, due/processed/deferred/failed counts and exact provider receipt or review state in the per-user ledger. It does not need an authenticated website session or a browser.

## Run it independently

From the existing backend directory, after installing lockfiles and building:

    npm run build
    node --env-file=/absolute/private/backend.env dist/src/agent-worker.js

Use the same approved Mongo and PostgreSQL database connection configuration as the API. Do not copy credentials to chat or expose any worker port. If environment variables are already securely injected, use npm run start:worker.

For a single cycle (including after a computer restart):

    node --env-file=/absolute/private/backend.env dist/src/agent-worker.js --once

Read its durable health/status independently:

    node --env-file=/absolute/private/backend.env dist/src/agent-worker.js --status
    node --env-file=/absolute/private/backend.env dist/src/agent-worker.js --health

The worker has no HTTP listener. LOCAL_ONLY environments must have local isolated database configuration. The database state and worker lease allow recovery across process crashes. The API uses APPLYONE_AUTOMATION_MODE=external to disable its embedded discovery/application/reporting cron schedules, while existing HTTP routes and frontend remain unchanged. The default old embedded mode remains compatible for existing installations. Do not start both modes deliberately.

## Local Mac

The existing scripts/run-clean-local.sh starts the existing API with external scheduler mode and a distinct headless process, on the exact same local database state. No frontend source changes are required. Check .runtime-local/automation-agent.log and the worker status command for evidence that it runs when the browser is closed. Closing the browser or signing out does not stop it; shutting down the Mac or local databases does.

## Production (laptop-off)

The existing backend/docker-compose.yml now contains independent api and automation-agent services using the same versioned image, restart policies and resource limits. The agent exposes no ports and its healthcheck tests the durable heartbeat. Configure persistent approved Mongo and PostgreSQL, and deploy both services on an approved continuously running host; close the frontend/API temporarily in staging and verify the worker still processes synthetic candidates. A truly laptop-off test must be done on that independent host, not on a Mac running this script.

Both AGENT_ALLOW_LIVE_SUBMISSIONS and AGENT_ALLOW_BACKGROUND_SUBMISSIONS default off. The worker does actual job discovery and preparation in dry run, but cannot send applications or charge quota. To enable real sends only after staging, prove employer-owned API authorization, verified user opt-in and eligibility, real paid subscription rules, private service-account Sheets connectivity, secure secrets, backup/restore and monitoring. Greenhouse public GET, Lever public feeds and hosted forms are not submission permission. Never use browser automation to bypass CAPTCHA, login, assessments, site rules or unapproved data disclosure.

See IMPLEMENTATION_ACCEPTANCE.md for detailed earlier components. The new test script is backend/scripts/test-headless-worker.cjs: it launches the actual independent OS process with a controlled synthetic-receiver transport and no HTTP API, then reopens the existing report API to verify tenant-specific results. Run only with the existing controlled isolated fixture runner (never real users).
