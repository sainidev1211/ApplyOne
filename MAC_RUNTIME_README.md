# Local Mac runtime (real data, no fixtures)
The original ApplyOne working copy and prior test data remain untouched. This separate optimized checkout has a genuine Mongo namespace (applyone_local_runtime) and its own persistent PGlite SQL data on port 55433. The previous test databases, synthetic candidate, fixture posting and controlled receipts are not read by this runtime. Only the existing real local administrator was provisioned; register an actual applicant on /signup. Never copy the private runtime folders, credentials, uploaded résumés, database contents or logs to GitHub.

The local administrator's email and password are in the Mac-only private .runtime-local/local-admin.json. This is not a production credential. No password changed and no secrets are included in the source archive. The user/applicant and administrator sites have separate origins and enforced API role checks.

Launch after closing previous running ApplyOne processes (if already running, no need to restart):

    bash scripts/run-clean-local.sh

This requires the existing local-only runtime files and dependency builds. It refuses to start if any designated port is occupied; it does not kill existing services. It starts Mongo using the preserved local database directory and selects only the isolated real runtime namespace. PGlite file data belongs to .runtime-local/postgres. Reserve port 55433 for this runtime and 27018 for Mongo. Ctrl+C stops only the processes started by this script. Never run the synthetic demo alongside the real platform.

- Applicant: http://localhost:3000/
- Jobs/Internships: http://localhost:3000/jobs?type=INTERNSHIP
- Admin: http://localhost:3001/portal-access/login
- API health: http://localhost:3002/health

Official public ATS feed refresh uses seven designated employer boards from scripts/import-vetted-local-boards.cjs. Run with no arguments for an authorized public import; already-fresh sources are skipped by durable cooldown. No payment/Google/Drive/Sheets/ATS employer submission credentials are configured. These integrations are disabled rather than simulated; user review, employer authorization and owner-provided credentials are required where applicable. Job fit, RAG, and ATS evidence scoring are implemented locally, not employer scores. Do not deploy this local database configuration publicly.
