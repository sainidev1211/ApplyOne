# ApplyOne local preview (Mac / Windows / Linux)

## Start a safe local synthetic demo

Open Terminal inside the extracted ApplyOne project directory. Node.js 22.12+ or 24 and npm are required. Do not create or load a production .env for this demo.

```sh
npm ci --ignore-scripts
npm run preview:local
```

Open **http://localhost:3000/**. Leave Terminal running; Ctrl+C stops the demo. Sign in at http://localhost:3000/login using **candidate@example.test / Fixture123**. This is a read-only visual demo using synthetic records, not an actual applicant account. It serves the built frontend and local fixture API on loopback only. It does not send applications, persist changes, take payments, access Drive, contact recruiters or run an admin backend. Do not enter personal details or real credentials. Unknown writes are denied. The single synthetic receipt on the dashboard is for illustration only.

## Actual isolated local full stack

This requires installed, running MongoDB **and PostgreSQL**; Redis is optional. No real account, external payment, Drive, AI or employer keys are needed for initial local testing. The original backend compose file starts Redis and API but does not provide the databases. Start your own dedicated databases, with local-only bindings; never connect to a production URI. Create a separate empty PostgreSQL database (applyone_dev) and user via your local database administration tools, and use a dedicated Mongo database (applyone_dev). Set the root .env locally; use these example variables with your own local credentials:

```dotenv
VITE_API_URL=http://localhost:3000
FRONTEND_URL=http://localhost:5173
PORT=3000
NODE_ENV=development
MONGODB_URI=mongodb://127.0.0.1:27017/applyone_dev
DATABASE_URL=postgresql://LOCAL_USER:LOCAL_PASSWORD@127.0.0.1:5432/applyone_dev
JWT_SECRET=REPLACE_WITH_RANDOM_64_HEX_CHARACTERS
ENABLE_NEW_CHECKOUT=false
REDIS_URL=
```

Generate JWT_SECRET with `openssl rand -hex 32`; keep it private. Leave external API credentials, employer board credentials, archive OAuth, email and AI settings unset. Do not copy a live .env. To initialize only your empty local development SQL database:

```sh
cd backend
npm ci --ignore-scripts
# Load your own local variables for the Prisma CLI (not production credentials).
set -a; . ../.env; set +a
npx prisma generate
# Verify DATABASE_URL points to your dedicated empty local database before running:
npx prisma db push
npm run build
npm run start:prod
```

In another terminal at the project root:

```sh
npm ci --ignore-scripts
npm run dev -- --host 127.0.0.1
```

Open http://localhost:5173/. Register a test candidate with synthetic data. Existing real admin accounts are not reset; provision a separate local admin as described in README. The full backend could not be run in the development cloud because its databases were unavailable. Do not use the public preview URL for real data. Real integrations require separate credentials and deployment validation. Shut down local services once finished.
