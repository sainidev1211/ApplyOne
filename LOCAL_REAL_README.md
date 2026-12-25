# ApplyOne real local platform

This source contains an actual database-backed development platform separate from the read-only synthetic demo. No production database, external credentials, user records, uploaded CVs, generated build, or local database files are included.

## Mac services (local only)

Requires Node.js 22.12+/24, npm, and MongoDB `mongod` installed. PostgreSQL **does not require a system install** in this development path: pinned PGlite implements PostgreSQL in a local persistent data directory and offers a loopback PostgreSQL wire server. Prisma schema apply, transactions, reads and writes were verified. PGlite is intended for isolated development, not production or high concurrency. Production requires appropriate separately configured Mongo and PostgreSQL with authentication/TLS, backups and professional operational review.

From the extracted clean project root:

```sh
node scripts/init-local-real.cjs
npm ci --ignore-scripts
npm run build:local-real
cd backend
npm ci --ignore-scripts
DATABASE_URL=postgresql://postgres@127.0.0.1:55432/postgres npx prisma generate
npm run build
```

Use separate Terminal tabs in the project directory. Keep all running; Ctrl+C stops each.

1. Mongo: `mongod --dbpath "$PWD/.local-dev/mongo" --bind_ip 127.0.0.1 --port 27018 --logpath "$PWD/.local-dev/mongo.log"`
2. PostgreSQL: `cd backend && node scripts/local-pg.mjs`
3. Initialize the **new isolated** SQL schema and local admin once: `cd backend && DATABASE_URL=postgresql://postgres@127.0.0.1:55432/postgres npx prisma db push && node --env-file=../.local-dev/backend.env scripts/provision-local-admin.cjs`
4. Real API: `cd backend && node --env-file=../.local-dev/backend.env dist/src/main.js`
5. Real frontends, from project root: `node --env-file=.local-dev/backend.env scripts/serve-local-real.cjs`

- Candidate website: http://localhost:3000/ ; signup at /signup and login /login.
- Admin website: http://localhost:3001/portal-access/login. Account `admin-local@example.test`; password generated in the local private .local-dev/test-accounts.json; inspect on your own machine, never paste into chat. This local account is not a production administrator.
- Real API health: http://localhost:3002/health. Candidate/admin origins are separate and backend authorizes roles. The admin/candidate login endpoints reject the other role.
- Dedicated Mongo: 27018; PGlite PostgreSQL: 55432. Project-local data persists. Redis optional and legacy notification queue is disabled without it.
- Don't run the old `npm run preview:local` at the same time: it is explicitly a separate read-only demo, also uses port 3000. Never rebind ports publicly or tunnel them.

## Real agent and ATS

Candidate profile and resume are in Mongo, SQL stores employer jobs, Mongo stores uniquely keyed application queue and evidence. Agent opt-in, role/employment/location and confirmed skill matching are deterministic. TF-IDF cosine sparse vectors retrieve bounded job excerpts and user-confirmed skills; source-labelled extractive generation explains matches and unknowns. No trained model or employer ATS grade is claimed, and no LLM is needed for retrieval. ATS computes text-derived evidence/keyword matching against a specific JD, with transparent factors/limitations; no fabricated 90+ score or vendor ATS claim.

Current job directory reads actual official employer sources and filters title/description, location and employment type. Closed, stale and synthetic listings are excluded. Employer submissions require board-owner-issued authorization and individual applicant review. Generic sites and pre-employment assessments require personal handoff. Unknown facts block the applicable form; ambiguous send results remain uncertain/non-retryable. Dashboard counts only independently accepted provider receipts as verified. The controlled local test uses a fictional source labelled test, and no external application is sent.

## Optional external integrations

Google signup/sign-in: supply user's own Google OAuth Web public client ID via `GOOGLE_CLIENT_ID`, explicitly opt in to local OAuth via `LOCAL_GOOGLE_ENABLED=true`, authorize candidate origin http://localhost:3000 in Google console. Set `VITE_GOOGLE_CLIENT_ID` to the same public ID only if needed; rebuild frontend. Never put client secrets in VITE variables. Disabled until owner-authorized config.

Google Drive archive: see README's dedicated owner-only folder and OAuth setup. Google Sheets application log requires separate opt-in and `DRIVE_ARCHIVE_SHEETS_ENABLED=true`, enabling Sheets and Drive APIs and allowing the designated owner's app-scoped folder. No public URLs, contact/receipt fields, credentials, or live tests.

Optional Razorpay checkout only with authorized **test** keys and flags `ENABLE_NEW_CHECKOUT=true`, `RAZORPAY_TEST_MODE=true`, `RAZORPAY_KEY_ID` beginning rzp_test_, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`. No live charges, renewal or entitlements in test mode; candidate workspace remains free. Do not enable until the owner provides authorized sandbox configuration and verified plan prices. Real LLM/email/payment/Drive external calls remain disabled without configuration; local password recovery is explicitly unavailable without secure email delivery.

## Verification and deployment caution

```sh
node --test scripts/pricing.test.mjs
cd backend && npm run test:agent
```

Controlled end-to-end fixture tests are explicit: `backend/scripts/seed-local-test.cjs` creates only labelled closed test data in the dedicated local databases; `node scripts/smoke-real-local.cjs` from root tests signup, login, persistence, manual application records, ATS and roles. Run `node scripts/smoke-pipeline-local.cjs` only after vetted fresh public sources are imported to observe actual minute scheduler, profile, evidence-based draft and explicit form-assist handoff. See LATEST_WORKFLOW_README.md for updated tests and the optional form assistant. `cd backend && node scripts/test-agent-mongo.cjs` exercises real Mongo queue with a controlled mocked provider in a SEPARATE database; never a real receipt. Test accounts and all credentials persist solely in the private .local-dev directory.

Do not deploy publicly until dependency advisories and production integration/security testing are complete. Original GitHub tracked upload files have been excluded from this sanitized deliverable and broad static upload serving removed; originals/remote history were not modified. Owner-approved future cleanup should remove tracked CVs from the public branch and assess history exposure separately, after preserving necessary authorized records.
