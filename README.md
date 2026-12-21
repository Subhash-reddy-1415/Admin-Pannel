# Matrimony Admin (admin-web)

The staff panel for SuperAdmin, Moderator and Tenant Moderator. React, TypeScript (strict), Vite, React Router, TanStack Query and Table, React Hook Form with Zod, Tailwind CSS, Lucide, Recharts. Built to the "Admin web frontend documentation". Member and parent logins are built in the mobile apps and are not part of this project.

**Status:** every screen in the documentation is built and runs on a built-in demo backend. The real FastAPI endpoints do not exist yet: see `docs/backend-contract.md`.

## Quick start

    npm install
    cp .env.example .env        # on Windows PowerShell: Copy-Item .env.example .env
    npm run dev                 # open the address it prints, usually http://localhost:5173

Needs Node 20.19 or newer.

## Demo mode

`VITE_USE_MOCK=true` (the default in `.env.example`) runs the whole panel without a backend, with sample data that lives in memory (a page refresh signs you out and resets some changes).

| Sign in as | Role |
|---|---|
| `superadmin@example.com` | SuperAdmin |
| `moderator@example.com` | Moderator |
| `tenant@example.com` | Tenant Moderator (Hyderabad Community) |

Password `Admin@12345678`, authenticator code `123456`. An invited person can be tried at `/invite/demo-invite`. Inviting or "Forgot password" shows a demo link on screen. The Tenants menu appears after a SuperAdmin turns on the "Tenants (Phase 3)" flag in Settings.

## Using the real backend

1. Set `VITE_USE_MOCK=false` and `VITE_API_BASE_URL=https://your-api` in `.env`.
2. The backend implements the endpoints in `docs/backend-contract.md` under `<base>/admin/*`.
3. Sign-in uses `Secure; HttpOnly; SameSite=Strict` cookies, so the admin app and the API must be on the same site. The profile returned at login carries a `csrf_token`, which the app sends back on every write.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm test` | 97 unit and API-rule tests (Vitest) |
| `npm run typecheck` | TypeScript strict check |
| `npm run build` | Typecheck and production build into `dist/` |
| `npm run preview` | Serve the production build locally |

`npm run build` **refuses to run with `VITE_USE_MOCK=true`**, so the demo logins can never be shipped by accident. Copy `.env.production.example` to `.env.production` for real builds.

## Folder map

    src/app            router, layout, theme, menu (nav.ts), lazy-loaded screens (App.tsx)
    src/features/*     one folder per menu item: pages, dialogs, types (auth, users, reports, ...)
    src/components     shared: data table, confirm dialog, status badge, SLA timer, form fields
    src/lib            api-client.ts (all server calls), permissions.ts, format, masking, csv, contrast
    src/lib/mock-*.ts  the demo backend, one file per area, with the rules the real server must enforce
    src/styles         design tokens (light and dark)
    docs               backend-contract.md
    e2e                planned Playwright tests

## What is built

| Area | Screens | Who |
|---|---|---|
| Sign-in | Login with authenticator code, accept invite with QR and recovery codes, forgot and reset password, session expired, 403, 404 | everyone |
| Daily work | Dashboard, Users and user detail, Verification queue (claim lock), Reports (deadline clocks), Content moderation (bulk approve), Suspensions and appeals | SA, M, TM |
| Compliance | Grievances (24 h and legal deadlines), Privacy requests (30-day deletion), Parent links (consent rule) | SA, M (privacy: SA) |
| Business | Plans and subscriptions, Payments and refunds (webhook-driven status), Announcements, Master data | SA |
| Configuration | Settings and feature flags (weights total 100%), Tenants (Phase 3), Staff and roles, Audit logs | SA (audit: all, scoped) |
| Account | My account: password, authenticator, recovery codes, sessions | everyone |

Every list pages, sorts and filters on the server and keeps its state in the URL. Searches that could hold a name, phone or email stay out of the URL. Every destructive action needs a reason and a confirmation, sensitive ones a fresh authenticator code, and every write is audit logged by the server.

## Not done yet

- The real backend endpoints (`docs/backend-contract.md` is the specification for them).
- Playwright end-to-end tests, Sentry error tracking, deadline alerts (a backend job), the incident register screen (72-hour breach report), penetration test, backup and incident drills.
- Production security headers, set at the host: Content-Security-Policy that allows the API and Storage domains, CORS limited to the admin origin, IP allowlist, `X-XSS-Protection: 0`. The app is a static single-page app: serve `dist/` over HTTPS and send every path to `index.html`.
- I have tested the logic and the build, not every screen by hand in a browser.
