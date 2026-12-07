# Optimistic Session Boot, Persistent SWR Cache, and Gated DB Boot Checks

We keep `defaultSsr: false` ([ADR-0003](./0003-tanstack-start-pg-and-cert-auth.md)) and eliminate the reload spinner, sequential loader waterfall, and cold-start DB overhead by caching non-sensitive session and page data in `localStorage` (stale-while-revalidate), lazy-loading Firebase, and gating runtime DB boot checks in production.

## Considered Options

- **Enabling SSR for authenticated routes**: Rejected because it reverses ADR-0003 (`defaultSsr: false`), complicates `localStorage` theming, Firebase Client SDK auth, and iframe Bearer token fallback, and duplicates auth/data-loading paths.
- **Keeping blocking `beforeLoad`, in-memory-only page cache, and unconditional runtime DB boot checks**: Rejected because every reload/new tab shows `AuthedPendingShell`, discards page data on refresh, and blocks cold-start requests on `information_schema` and seed queries.

## Consequences

- `src/lib/app-context.tsx` caches `{ account, draftState, cachedAt }` in `localStorage` (`openwrt_session_cache`, 7-day TTL matching `owrt_session`, cleared on sign-out or `401`). On reload or new tab, `ensureSessionBooted()` resolves immediately from cache so `AppShell` and child route loaders start in parallel, while `GET /api/auth/session-status` revalidates silently in the background.
- `src/lib/client-cache.ts` persists read slices (`openwrt_cc:*`, 24h max age, cleared on sign-out or `401`) for stale-while-revalidate on page reload and triggers `router.invalidate()` via `subscribeCacheRevalidation()` once fresh data arrives.
- `src/lib/firebase.ts` dynamically imports `firebase/app` and `firebase/auth` on sign-in/sign-out, and `src/routes/__root.tsx` loads Google Fonts non-blocking.
- `src/server/db.ts` (`shouldRunDbBootChecks()`) skips `bootStatus` (`information_schema`) and `ensure*` checks when `NODE_ENV === 'production'` or `VERCEL === '1'`, unless `RUN_DB_BOOT_CHECKS=true` is explicitly set. `ADMIN_EMAIL` bootstrap runs automatically on login (`ensureBootstrapAdminForLogin` in `POST /api/auth/session`) with zero cold-start overhead.
