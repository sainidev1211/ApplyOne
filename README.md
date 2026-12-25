# ApplyOne — Real application workspace

ApplyOne is a React/Vite and NestJS career workspace with real Mongo-backed accounts and agent tasks, and Prisma/PostgreSQL employer listings. For the tested local applicant/admin servers, start with [LOCAL_REAL_README.md](LOCAL_REAL_README.md). See [OPTIMIZATION_README.md](OPTIMIZATION_README.md) for measured backend efficiency and watchlist improvements; [LATEST_WORKFLOW_README.md](LATEST_WORKFLOW_README.md) for the new recurring refresh, manual tracking, pipeline and explicit form-assist implementation and verification limits. The older frontend/Supabase architectural references below are historical; the real runtime uses the Nest API. New integrations remain disabled without explicitly authorized provider credentials.

---

## 1. Project Architecture & Folder Layout

The project follows a **Feature-Based clean architecture** layout. Business logic, authentication triggers, database queries, and external APIs are abstracted into service layer modules, decoupling them from UI rendering cards.

```
src/
 ├── assets/          # Static assets (images, vectors, fonts)
 ├── config/          # Centralized configuration (constants, navigation, pricing)
 ├── design-system/   # Custom Light/Dark/System theme context and variables
 ├── components/      # UI components (Design System core controls)
 │    ├── ui/         # Generic accessible components (Button, Input, Card, Badge, etc.)
 │    └── shared/     # Shared components (Navbar, Footer, SEO)
 ├── features/        # Business logic partitions (marketing landing, credentials)
 ├── layouts/         # Layout shells (MainLayout, AuthLayout, DashboardLayout)
 ├── routes/          # Centralized router paths and intercepting guards (ProtectedRoute)
 ├── services/        # Clean service wrappers (Logging, Analytics, Storage, Supabase)
 ├── store/           # Zustand state containers (authStore, toastStore)
 ├── types/           # Type declarations and database schemas
 ├── utils/           # Custom helper scripts (class-name merger `cn`, validation)
 └── supabase/        # Database triggers, indices, and tables definitions
```

---

## 2. Technology Stack & Key Libraries

- **Framework**: [React 19](https://react.dev) + [Vite](https://vite.dev) (TypeScript)
- **Styling**: [Tailwind CSS v4](https://tailwindcss.com) (utility classes, direct @theme overrides, custom animations)
- **State Management**: [Zustand](https://github.com/pmndrs/zustand) (centralized auth session, profile caching, toaster notifications)
- **Form Controls**: [React Hook Form](https://react-hook-form.com) (optimizes field rendering triggers)
- **Validation Schema**: [Zod](https://zod.dev) (strict client-side constraints validation)
- **Animations**: [Framer Motion](https://www.framer.com/motion/) (micro-interactions, fade-in reveals, slide-in toasts)
- **Auth & Database**: [Supabase JS SDK](https://supabase.com/docs) (RLS authorization schema)

---

## 3. SOLID Service Abstractions

To protect page components from direct API provider locks (DIP - Dependency Inversion Principle), all asynchronous operations are piped through clean service interfaces and return a standardized envelope format:

```typescript
export interface ServiceResponse<T> {
  success: boolean;
  data: T | null;
  error: string | null;
  message: string | null;
}
```

- **LoggingService**: Abstraction over APM tools (e.g. Sentry/OpenTelemetry).
- **AnalyticsService**: Integrations manager for analytics engines (e.g. Mixpanel, Clarity, Google Analytics).
- **StorageService**: File upload manager for resume PDFs and avatar uploads.
- **NotificationService**: Trigger pipeline for email, push feeds, SMS, and in-app updates.
- **AuthService / ProfileService**: Wrappers around Supabase Auth API calls and `public.profiles` database tables.

---

## 4. Setup & Running Locally

### Prerequisites
- Node.js (v18 or higher recommended)
- npm or yarn

### Installation Steps

1. **Clone the repository and enter the directory**:
   ```bash
   cd ApplyOne
   ```

2. **Install dependency packages**:
   ```bash
   npm install
   ```

3. **Configure environment credentials**:
   Copy `.env.example` to `.env` and insert your Supabase credentials:
   ```bash
   cp .env.example .env
   ```

4. **Initialize database schema**:
   Execute the query instructions inside [schema.sql](file:///e:/ApplyOne/src/supabase/schema.sql) within your Supabase SQL editor. This:
   - Sets up the `public.profiles` table.
   - Configures database triggers matching new sign-ups.
   - Applies strict Row Level Security (RLS) policies.

5. **Start the local development server**:
   ```bash
   npm run dev
   ```

---

## 5. Historical Simulation Mode (not the real local platform)

If `VITE_SUPABASE_URL` is omitted or contains a `placeholder` value, **ApplyOne automatically transitions to Simulation Mode**.
- Registration, login, password recovery, profile editing, and verification updates are simulated locally.
- Session profiles are cached in `localStorage` to preserve login states on page refresh.
- To bypass the unverified email screen, sign in using password `verified123` or email `verified@applyone.com`.

---

## 6. Accessibility & Optimization Compliance

- **Accessibility (WCAG 2.1 AA)**: All inputs incorporate native labelling, custom layout boxes leverage `aria-describedby` error linkages, modal items handle overlay close triggers, and text values retain contrast boundaries.
- **Optimizations**: Heavy views (such as the Landing or Dashboard layouts) utilize dynamic imports via `React.lazy()` for route code splitting. Layout shifts are prevented using strict SVG heights, and buttons include standard loading triggers.
- **SEO Elements**: Every path mounts a custom `<SEO />` tag manager updating title banners, OpenGraph tags, and canonical links.

## Free candidate workspace and Application Agent

Candidate login no longer depends on a paid subscription. The dashboard, saved resume workspace, ATS evaluation, matching preferences, and application queue are separate from billing history. New checkout is disabled by default (`ENABLE_NEW_CHECKOUT=false`). Existing subscriptions and payment records are not deleted. Legacy provider webhook secrets are required for verified callbacks; no payment is triggered by login.

The new backend application agent is JavaScript (`backend/src/agent`); public ATS import handling is JavaScript (`backend/src/job-import/job-import.service.js`, `provider-core.js`); the private Drive archive is JavaScript (`backend/src/drive-archive`). The established NestJS controller/auth/admin/database modules still have TypeScript source and compile to Node.js JavaScript with decorator metadata. A wholesale source migration of those modules is intentionally deferred to avoid breaking their dependency injection, validation, and database contracts. The production runtime is JavaScript via `npm run build` and `npm run start:prod` in `backend`.

### Workflow and truthful status

1. Candidate explicitly enables the agent, enters target role keywords, confirmed skills, locations, employment types/work modes and chooses a daily limit of 1–10.
2. Admin adds employer-approved public Greenhouse or Lever board sources in the admin portal. The importer retrieves official listings, uses deterministic job IDs/upserts (no fabricated import success), records true added/updated counts, and expires imported entries if not refreshed within 36 hours. The scheduler checks up to three due sources each minute, normally refreshes each source every six hours, and applies bounded exponential failure backoff.
3. The agent prepares matching jobs using confirmed candidate profile/resume, with a per-candidate durable Mongo queue, deduplication, atomic lease/revision and daily quota. The listed-skill score is keyword overlap, not an employer ATS score or proof of eligibility. Required skills, compensation and residency should be checked at review.
4. Candidate reviews each job. Unsupported employer forms, required custom questions, extra consent, CAPTCHA, applicant assessments and sign-ins require personal handoff. Candidate-reported submission is distinctly unverified. All uncertain/initiated submissions are non-retryable until independently reconciled. No generic scraping or arbitrary-site automated application submissions are implemented.
5. Optional real Greenhouse submission is available **only** when the employer supplies a Job Board API key and explicitly authorizes ApplyOne to submit for that board. Set server-only `GREENHOUSE_AUTHORIZED_BOARDS` as a JSON mapping of board token to authorized key (never browser variables). Candidate confirms the actual name matching their profile and explicitly authorizes sending the saved resume, email, phone and name to that employer. The worker verifies the official active posting and required questions, claims the queue state atomically before one POST, and treats ambiguous responses as uncertain. It never retries a potentially sent request. Official interface: https://developers.greenhouse.io/job-board.html#submit-an-application. Leave unset if authorization is unavailable.

### Admin security and recovery

Log in at `/portal-access/login` with your existing administrator account. The dedicated API endpoint refuses non-admin accounts, protected candidate-resume downloads require JWT and admin role, and applicant data is downloaded through authenticated API calls. `JWT_SECRET` must be a strong server-only value and Google sign-in must be configured with the correct `GOOGLE_CLIENT_ID` (the public frontend OAuth client ID must match). The project does not set or reset any live password. An existing admin can change their own password in the admin security panel using their current password, or use the configured secure email recovery flow; password change invalidates previous sessions. Existing accounts must be provisioned by the deployment owner in the Mongo user collection with role `ADMIN`, active status, and an appropriately bcrypt-hashed password. Do not use development examples as real credentials. Do not put passwords, OTPs, API tokens or private credentials in Git or frontend environment files.

### Optional owner-only Google Drive archive

The normal private Mongo profile remains canonical. A candidate may explicitly opt in to a separate current copy of their application-relevant profile, confirmed matching preferences and chosen default resume. This does **not** authorize an employer submission. The dedicated admin-owned Drive folder must be in **My Drive**, with exactly one owner and no public, anyone-with-link, domain, group, other-user, or shared-drive access. The server uses the configured owner's OAuth refresh token; credentials are never sent to the browser. A personal OAuth owner can create files in My Drive (a standalone service account cannot own files in ordinary My Drive). Set the following as encrypted server environment values, not `VITE_*`, in the deployment environment:

- `DRIVE_ARCHIVE_FOLDER_ID`, dedicated private folder ID.
- `DRIVE_ARCHIVE_OWNER_EMAIL`, the owner of that folder and OAuth account.
- `DRIVE_ARCHIVE_ADMIN_LOGIN_EMAIL`, the single allowed administrator login in ApplyOne. It may differ from the Drive owner, but must be an active admin.
- `DRIVE_ARCHIVE_CLIENT_ID`, `DRIVE_ARCHIVE_CLIENT_SECRET`, `DRIVE_ARCHIVE_REFRESH_TOKEN`, obtained by the designated owner through a secure Google OAuth authorization flow. Grant only the Drive access needed for this dedicated folder, e.g. `drive.file` where the folder has been explicitly selected/authorized to the app. The API needs to verify `about.user.emailAddress`, folder/file permissions and create/read/update/delete only records in the authorized folder. A manual OAuth setup is required; do not paste credentials into chat or source code. If permissions cannot be fully verified, the feature fails closed. No setup is performed during development tests.

Each opted-in candidate gets an opaque per-record folder with `Applicant record.json` and the current résumé file. Links are private administrator-only Drive URLs, never public links; the applicant views their own application-relevant details inside ApplyOne. The admin view verifies both JWT role and designated login, auditable list/read/download, current data hash and folder ACL before display/download. The agent uses the Drive snapshot only when digest-validated and matching canonical profile/preferences; on stale/unavailable/tampered data it uses confirmed canonical data instead. No passwords, OTPs, payment or identity-document fields are exported. Resume bytes are copied exactly as the applicant chose, so the UI explains they should remove sensitive identifiers before consenting.

The archive synchronizes on explicit sync, agent processing when changed, and hourly maintenance. Retention is 180 days after the last material update or opt-in. Withdraw consent to deny access immediately and permanently remove the application-managed Drive JSON/resume, with deletion retried if unavailable; unrelated files in a folder are not deleted. Minimal access audit events are retained for 365 days. The archive remains disabled with no OAuth variables or consent, and the free dashboard continues using private Mongo.

### Verification (local only)

```sh
npm ci --ignore-scripts
npm run build
cd backend
npm ci --ignore-scripts
# Configure a local test DATABASE_URL for Prisma client generation; no migration is necessary for build.
npm run prisma:generate
npm run build
node --test test/agent/*.test.js
```

Tests use synthetic applicant data and mock Google/ATS responses; they do not touch real credentials, Drive, employers, emails or production databases. `scripts/smoke-local.cjs` is an optional browser smoke fixture requiring Playwright + a working Chromium binary and a local Vite preview server. Run only against local synthetic data. Full deployment/database integration requires a separately configured isolated Mongo/Postgres environment and production authorization/review before use.

### Pricing preview and dashboard verification

The three proposed monthly packages are Professional ₹299 (approximately ₹9.97/day), Premium ₹399 (₹13.30/day), Elite ₹499 (₹16.63/day). Daily equivalents divide by 30. Proposed allowances are 3, 5, and 10 preparations per day; they are not active paid entitlements and never guarantee submissions or employment. Public preview configuration is separate from actual existing billing rows. New seed defaults are inactive; runtime initialization never overwrites existing plan prices. The candidate dashboard displays the agent’s deduplicated employer-confirmed submissions, separate unverified user-reported submissions, attempted/uncertain states and pending/handoff, with source, company, title, date/time, status and verified receipt. Historical admin-entered metrics are preserved separately.

Run `node --test scripts/pricing.test.mjs` from the root to verify monthly and approximate daily rates.
