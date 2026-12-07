# TanStack Start, Raw `pg` SQL, and X.509 Firebase Token Verification

We use **TanStack Start** (React 19 + TanStack Router + Vite 8 + Nitro/Vercel) with client-rendered UI routes (`defaultSsr: false`) and unified Web-standard `/api/*` server routes (`src/routes/api/$.ts` -> `src/server/api-handler.ts`). Persistence remains **PostgreSQL on Supabase** via `pg.Pool` with raw parameterized SQL (`src/server/db.ts`), and authentication continues to use **Firebase Auth (Google OAuth)** verified directly against Google's public X.509 certificates (`src/server/firebase-verify.ts`) with HMAC-SHA256 `owrt_session` cookies (`src/server/auth.ts`), alongside standard REST API routes (`/api/config/*` for OpenWrt `scripts/sync-config.sh` and Bearer-authed mobile clients).

## Considered Options

- **Plain Vite SPA + Express 4 (`src/server/api.ts`)** *(superseded)*: Worked on Node and Vercel Serverless, but relied on manual `window.history.pushState` routing and lacked built-in loader-level SWR caching, intent preloading, and request deduplication.
- **TanStack Start with Server Functions (`createServerFn`) for Web UI + Separate `/api/*` Routes**: Rejected to avoid maintaining duplicate auth, RBAC, and validation pipelines between web RPC calls and Bearer-authed mobile/OpenWrt HTTP clients.
- **Next.js (App Router) + Prisma + `firebase-admin`** *(previously adopted in superseded ADR-0001; dropped)*: Rejected because an invite-only admin panel gains no benefit from Next.js SSR/RSC/ISR complexity, Prisma adds serverless cold-start friction under Supavisor Transaction Mode (port `6543`), and `firebase-admin` requires provisioning a Firebase service account private key.
- **Supabase Auth**: Rejected in favor of Firebase Auth because the team prefers Google OAuth via Firebase's web SDK *(the native Firebase Android SDK assumption was later superseded by Chrome Custom Tab + PKCE handoff for BYO-Server Android distribution; see [ADR-0007](./0007-kotlin-android-byo-server-and-pkce-auth.md))*.

## Consequences

- Web UI navigation and data loading use TanStack Router's type-safe file routes (`src/routes/*`), URL search params, intent preloading (`defaultStaleTime: 0`, `defaultGcTime: 10m` in `src/router.tsx`), and our in-memory client TTL cache + idle warmup (`src/lib/client-cache.ts`, `src/lib/prefetch.ts`), paired with optimistic toggles and rollback on error.
- Setting `defaultSsr: false` in `src/start.ts` keeps Firebase Client SDK auth, `localStorage` dark/light theming, and iframe Bearer token fallback simple and hydration-clean while serving all `/api/*` endpoints through TanStack Start + Nitro.
- Existing REST contracts (`/api/config/*` protected by `Authorization: Bearer <ROUTER_SECRET>`, plus Bearer-authenticated endpoints for mobile clients) are served from the single Web-standard handler so `scripts/sync-config.sh` requires zero router-side changes.
- Protected endpoints continue enforcing either the `HttpOnly` `owrt_session` HMAC cookie (with CSRF checks) or `Authorization: Bearer <token>` against the `accounts` allowlist in Supabase, with Supavisor Transaction Mode (port `6543`) and RLS lockdown unchanged.
