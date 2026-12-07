# Optimistic Session Boot and Gated Production DB Boot Checks

We keep `defaultSsr: false` ([ADR-0003](./0003-tanstack-start-pg-and-cert-auth.md)) and eliminate the reload spinner and cold-start waterfall by caching the non-sensitive session snapshot in `localStorage` on the client and gating runtime DB schema/seed checks in production.

## Considered Options

- **Enabling SSR for authenticated routes**: Rejected because it reverses ADR-0003 (`defaultSsr: false`), complicates `localStorage` theming, Firebase Client SDK auth, and iframe Bearer token fallback, and duplicates auth/data-loading paths.
- **Keeping blocking `beforeLoad` + unconditional runtime DB boot checks**: Rejected because every reload/new tab shows `AuthedPendingShell` while waiting sequentially for `GET /api/auth/session-status` (which itself blocks on cold-start `information_schema` and seed queries) before child route loaders can start.

## Consequences

- `src/lib/app-context.tsx` caches `{ account, draftState, cachedAt }` in `localStorage` (`openwrt_session_cache`, 7-day TTL matching `owrt_session`, cleared on sign-out or `401`). On reload or new tab, `ensureSessionBooted()` resolves immediately from cache so `AppShell` and child route loaders start in parallel, while `GET /api/auth/session-status` revalidates silently in the background.
- If a session expired or an `Account` was disabled/changed role while away, the user may briefly see the cached `AppShell` until background revalidation or a `401` response redirects to `/login`.
- `src/server/db.ts` (`shouldRunDbBootChecks()`) skips `bootStatus` (`information_schema`) and `ensureBootstrapAdmin` / `ensureRouterSettingsRow` / `ensureBaselineConfigIntegrity` when `NODE_ENV === 'production'` or `VERCEL === '1'`, unless `RUN_DB_BOOT_CHECKS=true` is explicitly set. Production deployments rely on `supabase/migrations/` having been applied beforehand.
