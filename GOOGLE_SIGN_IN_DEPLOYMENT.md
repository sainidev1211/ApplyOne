# ApplyOne Google Sign-in on Vercel

## Correct deployment layout

Use two Vercel projects connected to this same repository, production branch
`main`. The existing public website stays a Vite frontend project rooted at the
repository root. A separate backend project must select Root Directory
`backend` and the **NestJS** framework. Inspect the actual project settings
first; two successful Vercel status checks do not prove that either project
serves NestJS. Do not repurpose a project with a production frontend domain.

The backend now has `backend/vercel.json` specifying the native NestJS preset
and a deterministic install command plus Prisma client generation. No custom
Output Directory or SPA rewrites are used in this project. Vercel's native
NestJS support detects `src/main.ts` and its existing `app.listen()` bootstrap
and routes requests to the web function. Use a supported Node.js 24 runtime.
Keep Build Command and Output Directory on the native preset defaults; the
backend project must not inherit frontend Vite build settings.

## Backend configuration (environment variables, not source code)

The owner must provision/verify these environment names in the **backend**
Vercel project. Do not copy values into Git or messages. Deploy a staging
environment with isolated data first; do not blindly run migrations, resets,
seeds, or delete existing user records. Verify backups and schema/index
compatibility before connecting the production database.

- `APPLYONE_SERVERLESS=true`: explicit function runtime mode even if Vercel's
  automatic system variables are disabled. Native Vercel deployments also
  enable the mode via `VERCEL=1`.
- `NODE_ENV=production`; do not set `LOCAL_ONLY=true`.
- `MONGODB_URI` and `DATABASE_URL`: existing durable, compatible external
  database endpoints, not local database instances. `JWT_SECRET`: the strong
  existing signing secret, at least 32 characters; replacing it revokes sessions.
- `FRONTEND_URL`: exact HTTPS frontend origins, comma-separated, canonical URL
  first (for example the owner's verified public website domains).
  `BACKEND_PUBLIC_URL`: the actual verified backend origin.
- `GOOGLE_CLIENT_ID`: existing Google OAuth Web Application client ID. This
  is a public identifier, but never expose credentials or database secrets.
  No OAuth client secret is required for this signed ID-token popup flow.
- `AGENT_ALLOW_LIVE_SUBMISSIONS=false`,
  `AGENT_ALLOW_BACKGROUND_SUBMISSIONS=false`,
  `APPLYONE_AUTOMATION_MODE=external` for initial auth/API verification.
  Keep real checkout off until separate production validation and approval.
  Optional Redis, email, Sheets, AI and payments settings are separate.

Configure the **frontend** project with `VITE_API_URL` set to the verified
HTTPS origin of the actual Vercel backend project (or agreed custom backend
domain). Do not substitute any guessed origin or old provider. If present,
`VITE_GOOGLE_CLIENT_ID` must exactly match backend `GOOGLE_CLIENT_ID`.
Deploy both projects so the new frontend build reads the new Vite environment.

In the existing Google Cloud OAuth Web client, verify the Authorized JavaScript
Origins include the public frontend origin(s), including the canonical
`https://www.applyone.co.in` and, if served, `https://applyone.co.in`. Preserve
already authorized local origins. The user must complete any required provider
authentication or consent. This flow does not ask for Drive or other scopes.

## Verify before claiming sign-in repaired

1. On the actual verified backend deployment, GET `/health` and
   `/health/ready`; require real JSON and readiness for both databases, not SPA
   HTML. GET `/api/v1/auth/google/config` from the actual frontend Origin;
   require 200 JSON, enabled:true, valid public client ID and exact CORS.
2. Run `node scripts/verify-production-auth.mjs <verified-backend-origin>
   https://www.applyone.co.in` from the repository root. It makes public
   read-only requests and prints no client IDs or tokens.
3. The owner must verify an actual sign-in/sign-up at the deployed site.
   New verified Google accounts complete the profile; returning Google
   subjects restore the existing account. Keep password accounts separate,
   preserve signed-token verification, and do not auto-link accounts by email.

## Serverless boundaries

A Vercel function is not a persistent agent or scheduler. The backend
disables embedded Cron jobs, intervals and timeouts in this environment.
The existing independent worker must not be started inside the API function.
Background application processing and Sheets reconciliation need a separately
authorized durable, authenticated scheduler/worker design; no cron, queue or
paid service is automatically created here.

Vercel's default function request/response body limit is 4.5 MB. The backend
caps new uploads at 4 MB (lower values are respected) to leave multipart
overhead. Large existing resume downloads and larger uploads need an approved
private-object direct-transfer design or eligible explicit provider limits;
never make private documents public to work around the limit. Mongo and
PostgreSQL pools are bounded and reused within a warm function instance,
but total connection counts, cold starts and deployment bundle size must be
measured on the actual configured project.

References: [NestJS on Vercel](https://vercel.com/docs/frameworks/backend/nestjs),
[Vercel monorepos](https://vercel.com/docs/monorepos),
[Vercel function limits](https://vercel.com/docs/functions/limitations),
[Google Identity Services setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid).
