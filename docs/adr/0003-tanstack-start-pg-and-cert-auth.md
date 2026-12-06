# TanStack Start, Raw `pg` SQL, and X.509 Firebase Token Verification

We are migrating the web panel from the transitional Express 4 + Vite SPA setup to **TanStack Start** (React 19 + TanStack Router + Vite 6 + Nitro/Vercel). Persistence remains **PostgreSQL on Supabase** via `pg.Pool` with raw parameterized SQL (`src/server/db.ts`), and authentication continues to use **Firebase Auth (Google OAuth)** verified directly against Google's public X.509 certificates (`src/server/firebase-verify.ts`) with HMAC-SHA256 `owrt_session` cookies (`src/server/auth.ts`), alongside standard REST API routes (`/api/config/*` for OpenWrt `scripts/sync-config.sh` and Bearer-authed mobile clients).

## Considered Options

- **Plain Vite SPA + Express 4 (`src/server/api.ts`)** *(transitional implementation; dropped as long-term target)*: Works cleanly on Node and Vercel Serverless, but relies on manual `window.history.pushState` routing and requires building and maintaining a bespoke client-side SWR cache, route preloading, and request deduplication layer. TanStack Start includes type-safe routing and built-in loader-level SWR caching natively on top of Vite.
- **Next.js (App Router) + Prisma + `firebase-admin`** *(previously adopted in superseded ADR-0001; dropped)*: Rejected because an invite-only admin panel gains no benefit from Next.js SSR/RSC/ISR complexity, `"use client"` boundaries add friction across interactive controls, Prisma adds serverless cold-start/bundle bloat and extra friction under Supavisor Transaction Mode (port `6543`), and `firebase-admin` requires provisioning a Firebase service account private key.
- **Supabase Auth**: Rejected in favor of Firebase Auth because the team prefers Google OAuth via Firebase's web and native Android SDKs.

## Consequences

- Web UI navigation and data loading use TanStack Router's type-safe routes, search params, and built-in loader SWR caching, paired with optimistic UI updates on toggles.
- Existing REST contracts (`/api/config/*` protected by `Authorization: Bearer <ROUTER_SECRET>`, plus Bearer-authenticated endpoints for mobile clients) are preserved via TanStack Start server routes so `scripts/sync-config.sh` requires zero router-side changes.
- Protected endpoints and server functions continue enforcing either the `HttpOnly` `owrt_session` HMAC cookie (with CSRF checks) or `Authorization: Bearer <token>` against the `accounts` allowlist in Supabase, with Supavisor Transaction Mode (port `6543`) and RLS lockdown unchanged.
