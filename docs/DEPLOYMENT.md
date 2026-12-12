# WedWish Production Deployment & Free-Tier Guide

WedWish is architected to deploy at **₹0 / $0 monthly infrastructure cost** using free tiers of **Supabase**, **Render**, **Cloudflare Pages**, and **GitHub**.

---

## 1. Supabase Production Setup

1. Create a production Supabase project in the region closest to India (e.g., **Mumbai `ap-south-1`** or **Singapore `ap-southeast-1`**).
2. Open **SQL Editor** and run the 4 migrations in exact order:
   1. `supabase/migrations/001_initial_schema.sql`
   2. `supabase/migrations/002_rls_policies.sql`
   3. `supabase/migrations/003_reservation_rpcs.sql`
   4. `supabase/migrations/004_suggestion_rpcs.sql`
   5. `supabase/migrations/005_service_role_grants.sql`
3. Configure **Authentication → Providers → Email**:
   - Ensure **Email** is enabled.
   - *(Recommended for zero-cost MVP)*: Toggle **Confirm email** **OFF** unless you connect a custom SMTP provider—Supabase's default free-tier mailer allows only 2 signup emails/hour and links can be invalidated by email link scanners.
4. Configure **Authentication → URL Configuration**:
   - **Site URL**: `https://<your-site>.pages.dev` (or your custom domain)
   - **Redirect URLs**: `https://<your-site>.pages.dev/**`
5. Copy `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` from **Project Settings → API**.

---

## 2. Backend Deployment (Render Free Tier)

1. Push this repository to GitHub.
2. In Render Dashboard, choose **New + → Blueprint** (uses [`render.yaml`](../render.yaml)) or **New Web Service**:
   - **Root Directory**: `backend`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
3. Set environment variables in Render:
   - `NODE_ENV=production`
   - `FRONTEND_URL=https://<your-site>.pages.dev` (exact origin without a trailing slash; comma-separated if adding a custom domain or Cloudflare preview URL such as `https://abc123.<your-site>.pages.dev`)
   - `SUPABASE_URL=...`
   - `SUPABASE_ANON_KEY=...`
   - `SUPABASE_SERVICE_ROLE_KEY=...` *(secret)*
   - `GUEST_SESSION_COOKIE_NAME=ww_guest_session`
   - `GUEST_SESSION_DAYS=90`

> **Note on Cross-Site Guest Cookies**: Because `*.pages.dev` and `*.onrender.com` are different domains, setting `NODE_ENV=production` configures the guest session cookie with `HttpOnly; Secure; SameSite=None` and strict `Origin` validation against `FRONTEND_URL`.

---

## 3. Frontend Deployment (Cloudflare Pages Free Tier)

1. In Cloudflare Dashboard, go to **Workers & Pages → Create → Pages → Connect to Git**.
2. Select your GitHub repository and configure:
   - **Root Directory**: `frontend`
   - **Build Command**: `npm run build`
   - **Build Output Directory**: `dist`
3. Add Environment Variables in Cloudflare Pages (Production & Preview):
   - `VITE_API_BASE_URL=/api` *(routes API calls through the included same-origin Cloudflare Pages Function [`frontend/functions/api/[[path]].js`](../frontend/functions/api/%5B%5Bpath%5D%5D.js) so `ww_guest_session` is a first-party cookie and works in Chrome Incognito, Safari, and mobile browsers)*
   - `BACKEND_ORIGIN=https://<your-render-service>.onrender.com` *(exact Render origin, no trailing slash)*
4. SPA routing is automatically handled by `frontend/public/_redirects` (`/* /index.html 200`), ensuring invitation links (`/wedding/:code`) and partner invite links (`/partner-invite/:code`) load cleanly on direct visits and page refreshes.

---

## 4. Free-Tier Limitations & Operational Notes

| Provider | Free-Tier Limits | Impact & Mitigation |
| :--- | :--- | :--- |
| **Supabase Free** | 500 MB DB storage, 5 GB egress, 50,000 MAUs, **pauses after 7 days of zero DB activity**. | No images are stored in Supabase (external product URLs only); restore paused project from Supabase Dashboard if inactive >7 days. |
| **Render Free** | 512 MB RAM, shared 0.1 CPU, 750 hours/month, **spins down after 15 minutes of inactivity** (~30–60s cold start). | All reservation locking and expiration run atomically inside PostgreSQL on API reads/writes (`expire_stale_reservations`), so cold starts never leave expired reservations stuck. |
| **Cloudflare Pages Free** | Unlimited static bandwidth, 500 builds/month. | Static React bundle deploys on push to `main` via Cloudflare Pages + GitHub CI. |
| **GitHub Actions Free** | 2,000 CI minutes/month (private) or unlimited (public). | Single fast CI job running `npm run test:backend` and `npm run build:frontend`. |

### Upgrading Later (Portability)
- No proprietary Cloudflare/Render runtime APIs are used in application logic.
- Moving to a paid tier or custom VPS requires only updating `FRONTEND_URL` and `VITE_API_BASE_URL` (using a custom domain such as `app.wedwish.com` + `api.wedwish.com` also allows switching cookies to `SameSite=Lax`).
