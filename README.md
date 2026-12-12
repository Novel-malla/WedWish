# WedWish — Collaborative Wedding Gift Registry (India-First MVP)

WedWish helps couples in India create a curated wedding gift wishlist and share a WhatsApp-friendly link with guests—so guests can browse, reserve, purchase, or suggest gifts **without creating an account**, while keeping couple visibility and guest privacy intact.

## Tech Stack

- **Frontend**: React.js (ES6+ JavaScript), Vite, React Router, CSS3
- **Backend**: Node.js, Express.js (ES6+ JavaScript), Supabase Auth JWT verification, HTTP-only guest session cookies
- **Database**: Supabase PostgreSQL (Row Level Security, deferred cross-table consistency triggers, atomic PL/pgSQL operations)

---

## Prerequisites

- **Node.js** `>= 20.x` (tested on `v24.x`) and **npm**
- A free **Supabase** account and project ([supabase.com](https://supabase.com)) — **Supabase CLI is not required**

---

## Step 1: Supabase Project & Database Setup

1. Create a new project in the [Supabase Dashboard](https://supabase.com/dashboard).
2. In your Supabase project, open **SQL Editor** → **New Query**.
3. Run the migration files in exact order:
   - Copy and run [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql)
   - Copy and run [`supabase/migrations/002_rls_policies.sql`](./supabase/migrations/002_rls_policies.sql)
   - Copy and run [`supabase/migrations/003_reservation_rpcs.sql`](./supabase/migrations/003_reservation_rpcs.sql)
   - Copy and run [`supabase/migrations/004_suggestion_rpcs.sql`](./supabase/migrations/004_suggestion_rpcs.sql)
   - Copy and run [`supabase/migrations/005_service_role_grants.sql`](./supabase/migrations/005_service_role_grants.sql)
4. Verify in **Table Editor** that all 9 tables were created:
   `users`, `weddings`, `guest_sessions`, `wedding_members`, `invitations`, `gifts`, `gift_reservations`, `gift_suggestions`, `notifications`.
5. Configure **Authentication** in Supabase Dashboard:
   - Go to **Authentication → Providers → Email**.
   - Ensure **Email** provider is enabled.
   - *(Recommended for local MVP testing)*: Under **Confirm email**, you can toggle email confirmation off during local testing so `POST /api/auth/register` immediately returns an active session token. (If confirmation is left enabled, the backend gracefully returns `requiresEmailConfirmation: true` and asks the user to verify their email before logging in.)
6. Gather your project keys from **Project Settings → API**:
   - `Project URL` → `SUPABASE_URL`
   - `anon public` key → `SUPABASE_ANON_KEY`
   - `service_role secret` key → `SUPABASE_SERVICE_ROLE_KEY` *(backend only — NEVER put this in `frontend/.env`)*

---

## Step 2: Environment Configuration

1. **Backend**:
   ```bash
   cp backend/.env.example backend/.env
   ```
   Fill in `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `FRONTEND_URL=http://localhost:5173`.

2. **Frontend**:
   ```bash
   cp frontend/.env.example frontend/.env
   ```
   Default `VITE_API_BASE_URL=http://localhost:5000/api` works with local development.

---

## Step 3: Install Dependencies & Run Locally

From the repository root:

```bash
npm run install:all
```

Start the Express backend (port `5000`) and React frontend (port `5173`) in separate terminals:

```bash
# Terminal 1 — Backend
npm run dev:backend

# Terminal 2 — Frontend
npm run dev:frontend
```

- Frontend URL: `http://localhost:5173`
- Backend Health Check: `http://localhost:5000/api/health`

---

## Step 4: Running Tests

Run backend automated tests (uses Node's built-in test runner + `supertest`, no live Supabase credentials required for unit/API contract suite):

```bash
npm run test:backend
```

Build frontend production bundle to verify zero syntax/import errors:

```bash
npm run build:frontend
```

---

## Production Deployment

See [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) for deploying to **Cloudflare Pages**, **Render Free Tier**, and **Supabase Free Tier**, along with free-tier limitations.
