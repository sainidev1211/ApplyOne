# Deploy Google sign-in safely
## Observed production issue
On 2026-12-25, the public Vercel browser bundle used the actual Render service
at `https://applyone-backend.onrender.com`. Its `GET /health` responded with
HTTP 200 JSON, but `GET /health/ready` and
`GET /api/v1/auth/google/config` both responded with HTTP 404 JSON. CORS
allowed `https://www.applyone.co.in`. The Vercel same-origin API path served
the SPA HTML fallback instead of a NestJS endpoint. This indicates a deployed
backend release mismatch, not a missing Google button or a need for insecure
client-side or fake authentication. This repository already contains the
server-verified Google ID-token implementation.

## Existing Render service
Use the EXISTING service, not a new paid service. Check the Render Dashboard's
linked Git repository, branch, root directory, build/start settings, recent
deployment commit/logs and DB readiness first. Public HTTP results cannot
prove private service configuration. A push to Git may trigger an automatic
deploy when the service tracks the affected branch and backend paths; otherwise
the owner must initiate the deploy. Never paste or print secret values.

For the current code on `main`, the native Node service build configuration is:
- Repository: `sainidev1211/ApplyOne`, branch `main`, root directory `backend`.
- Node 24 (same as GitHub validation and Dockerfile).
- Build command: `npm ci --include=dev --ignore-scripts && npm run prisma:generate && npm run build`.
- Start command: `npm run start:prod` (compiled entry `dist/src/main.js`).
- Health check: `/health/ready` after initial staging/DB verification. Render supplies PORT.
- Alternatively use the existing `backend/Dockerfile`: root `backend`, Dockerfile
  `./Dockerfile`, build context `.` (do not configure both runtime types).

Before migrating or deploying against existing production data, review schema
compatibility and backups and test with authorized staging data. Do not run
destructive resets, seeds, storage changes or migrations blindly. Do not resume
payments or live employer submissions as part of enabling sign-in.

## Configuration and verification
- Server-side Render configuration: `NODE_ENV=production`,
  `FRONTEND_URL=https://www.applyone.co.in,https://applyone.co.in` (canonical first),
  `BACKEND_PUBLIC_URL=https://applyone-backend.onrender.com`,
  `GOOGLE_CLIENT_ID` = the existing OAuth web client's exact public ID.
  Securely provision/verify `MONGODB_URI`, `DATABASE_URL`, and a strong
  existing `JWT_SECRET` through Render. Do not put them in Git or VITE_ variables.
  Ensure the production DB endpoints and existing data/indexes are compatible.
- Vercel production build: `VITE_API_URL=https://applyone-backend.onrender.com`.
  `VITE_GOOGLE_CLIENT_ID` is optional; if set it must match the backend ID.
  Only use authorized configuration/credential provisioning. Do not expose a
  Google client secret; this popup ID-token flow does not need one.
- In the existing Google Cloud OAuth Web application client, verify Authorized
  JavaScript origins include `https://www.applyone.co.in` and, if served,
  `https://applyone.co.in`; preserve previously authorized local development
  origins. Verify consent screen/account eligibility. The GIS popup JavaScript
  callback exchanges a signed ID token, not an OAuth redirect to a localhost
  backend. Do not grant extra Drive or other scopes for sign-in.
- After both deployments, run `node scripts/verify-production-auth.mjs`.
  It sends only public GET requests and requires valid JSON, both databases ready,
  enabled Google configuration, exact CORS origin and no-store.
- Then the owner can test an actual Google account on the deployed /login and
  /signup pages: newly signed-in candidate completes their profile, returning
  verified Google subject restores the same existing account, refresh restores
  the backend-issued session. Password accounts stay separate; never bypass
  signed-token verification or silently link by email. Do not report live
  Google sign-in as working until verified.

References: [Render deploys](https://render.com/docs/deploys),
[Render monorepos](https://render.com/docs/monorepo-support),
[Google Identity Services setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid).
