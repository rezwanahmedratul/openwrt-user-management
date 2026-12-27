# OpenWrt User Management — Design Specification

> Status: Confirmed & aligned with implemented codebase. See [GLOSSARY.md](../GLOSSARY.md) for canonical terms and [docs/adr/](adr/) for architectural decisions.

## 1. Problem & Goal
Managing per-MAC internet access on OpenWrt via LuCI or SSH (`/etc/config/firewall` + `/etc/ethers`) is slow and error-prone. This project provides a **Vercel-hosted web panel** (and mobile-ready REST API) where `ADMIN` and authorized `MEMBER` accounts can manage `DEVICE`s, `Group`s, and time restrictions, preview/undo/redo `Draft Action`s, and **Publish** versioned `firewall` and `ethers` configs for the OpenWrt router to poll and apply automatically.

## 2. Tech Stack & Architecture
- **Framework (see [ADR-0003](adr/0003-tanstack-start-pg-and-cert-auth.md))**: **TanStack Start** (React 19, TypeScript, TanStack Router file-based routes with `defaultSsr: false`, Vite 8, Tailwind CSS v4, Lucide Icons) deployed via Nitro/Vercel, with unified Web-standard `/api/*` server routes (`src/routes/api/$.ts` → `src/server/api-handler.ts`) serving both the web panel and Bearer-authed mobile/OpenWrt clients.
- **Database**: PostgreSQL on Supabase via `pg.Pool` (`src/server/db.ts`) using raw parameterized SQL (`translatePlaceholders`) compatible with Supavisor Transaction Mode (port `6543`) and RLS lockdown (`supabase/migrations/0001_initial_schema.sql`, with dev/opt-in boot-time DDL guards via `RUN_DB_BOOT_CHECKS`).
- **User Auth**: Firebase Auth (Google OAuth on client via `src/lib/firebase.ts`, configured via `VITE_FIREBASE_*` env vars). Server verifies RS256 Firebase ID tokens against Google's public X.509 certificates (`src/server/firebase-verify.ts`) and issues `HttpOnly`, `Secure`, `SameSite=None`, `Partitioned` HMAC-SHA256 `owrt_session` cookies (`src/server/auth.ts`, 7-day TTL for web). Protected routes also accept `Authorization: Bearer <token>` (both server HMAC session tokens and 3-segment RS256 Firebase ID tokens) for mobile/API clients.
- **Native Android Client & BYO-Server PKCE Auth (see [ADR-0007](adr/0007-kotlin-android-byo-server-and-pkce-auth.md))**: Open-source native Kotlin + Jetpack Compose Android client (`android/`, Android 11+ / API 30+, `targetSdk = 35`, 4 GB+ RAM) connects dynamically to one active self-hosted **Server Instance** URL at a time (`GET /api/auth/config` discovery) via system browser (`Intent.ACTION_VIEW`) + PKCE (`POST /api/auth/mobile-code` → `openwrtmanager://auth/callback` → `POST /api/auth/mobile-exchange`), minting a 30-day sliding HMAC Bearer token (`POST /api/auth/refresh`) stored encrypted via Android Keystore (Tink AEAD). Logout is split into `POST /api/auth/logout` (single-device local/cookie logout) and `POST /api/auth/logout-all` (increments `accounts.token_version` to revoke all sessions). Vercel deployments ignore Android/docs/CI-only commits via `scripts/vercel-ignore.sh`.
- **Router Auth**: Static `Authorization: Bearer <ROUTER_SECRET>` for `/api/config/*` router sync endpoints.
- **Error Sanitization**: Internal infrastructure, database, environment-variable, and token-verification diagnostics are never exposed to the browser or API clients (for any role or environment). Sanitized `500`/`503` responses return a generic message with a short opaque `Reference: <id>` matched to server `console.error` logs, while actionable validation and access-control errors remain user-facing. The root router (`src/routes/__root.tsx`) provides a generic `errorComponent` for unhandled client/loader crashes.

## 3. Accounts, RBAC & Account Deletion
- **Invite-only & Bootstrap Admins**: Unknown Google emails not pre-added by an `ADMIN` are rejected on login (`403`). Emails configured in `ADMIN_EMAIL` (supports comma-separated addresses) are automatically provisioned or promoted to an active `ADMIN` account on sign-in (`ensureBootstrapAdminForLogin` in `POST /api/auth/session`) as well as on dev boot (`ensureBootstrapAdmin`).
- **`ADMIN`**:
  - Full access to all `Group`s and `Ungrouped` `DEVICE`s.
  - Manage `Account` invites, roles (`ADMIN`, `MANAGER`, `MEMBER`), status (`ACTIVE`/`DISABLED`), and per-`Group` `Group Permission`s (`VIEW` / `MANAGE`).
  - Edit `Base Firewall Template`, toggle `Allow All Mode`, view `/preview` (`Published Config` diffs & version history), view `Audit Log`, view `Router Heartbeat` / `Router Sync Log` status, issue/cancel **Reboot Request**s, undo/redo any unpublished `Draft Action`, and `Publish`.
- **`MANAGER`**:
  - Sees **only** `Group`s explicitly assigned to them via `Group Permission`, plus `Router Heartbeat` status on Overview.
  - **`VIEW`**: Read-only view of assigned `Group`s and their `DEVICE`s (no `Settings` access).
  - **`MANAGE`**: Can toggle allow/block, add/edit/remove/bulk-import `DEVICE`s in assigned `Group`s, edit assigned `Group` metadata/schedules, access `Settings` to stage timed `Allow All Mode` (up to **7 days**, `1, 2, 3, 6, 8, 12` hours presets or date+time), issue/cancel **Reboot Request**s, undo/redo their own client-local `Draft Action`s, and `Publish`.
- **`MEMBER`**:
  - Sees **only** `Group`s explicitly assigned to them via `Group Permission`, plus `Router Heartbeat` status on Overview.
  - **`VIEW`**: Read-only view of assigned `Group`s and their `DEVICE`s (no `Settings` access).
  - **`MANAGE`**: Can toggle allow/block, add/edit/remove/bulk-import `DEVICE`s in assigned `Group`s, access `Settings` to stage timed `Allow All Mode` (up to **3 days**, `1, 2, 3, 6, 8, 12` hours presets or date+time), undo/redo their own client-local `Draft Action`s, and `Publish`, but **cannot** edit `Group` metadata or schedules.
- **Account Deletion (`DELETE /api/admin/accounts/:id`)**:
  - Requires explicit confirmation in the Settings UI modal before deletion.
  - Blocks self-deletion (`400`) and enforces the last-active-`ADMIN` guard (`400`) on `DELETE` as well as `PATCH`.
  - Allows deleting any non-self `Account` (`MANAGER`, `MEMBER`, and secondary `ADMIN`, including accounts that authored `Published Config`s) while preserving history via `ON DELETE SET NULL` and author label snapshots (`actor_label` / `published_by_label`) on `audit_logs` and `published_configs`.

## 4. Domain Rules & Config Generation
- **`DEVICE`**:
  - Unique MAC address (normalized uppercase `AA:BB:CC:DD:EE:FF`).
  - Unique `ethers` name (auto-sanitized: spaces → `_`, `[A-Za-z0-9_-]` only, max 64 chars).
  - Live + server-side duplicate check for both MAC address and name.
  - Belongs to at most one `Group` (`Ungrouped` = `ADMIN`-only).
- **`Group`**:
  - Named collection of `DEVICE`s with an enabled/disabled state and optional OpenWrt schedule:
    - `start_date` (`YYYY-MM-DD`), `stop_date` (`YYYY-MM-DD`)
    - `start_time` (`HH:MM`), `stop_time` (`HH:MM`)
    - `weekdays` (`Mon`–`Sun`)
    - Emits `option utc_time '0'` when time/date restrictions are set so the router evaluates schedules in local time.
- **Generated `/etc/config/firewall`**:
  - Starts with `Base Firewall Template`.
  - Appends one `config rule` (`target 'ACCEPT'`) per active `Group` named after the `Group`, containing `list src_mac` for each allowed `DEVICE` in that `Group` + any schedule options.
  - **Safety rule**: Any `Group` with 0 allowed `DEVICE`s (or disabled) is **omitted** (never emits an `ACCEPT` rule without `src_mac`).
  - Allowed `Ungrouped` `DEVICE`s are placed into a single `'Allow Ungrouped'` rule (also omitted if empty).
  - If `Allow All Mode` is ON, appends `config forwarding` (`lan` → `wan`).
- **Generated `/etc/ethers`**:
  - `<MAC> <Sanitized_Name>` lines sorted deterministically (case-insensitive by name, then MAC).

## 5. Draft, Undo/Redo, Publish, Version Revert & Audit Log
- **Client-Local Draft Staging (see [ADR-0008](adr/0008-client-local-draft-staging-and-batch-publish.md))**: Edits to `DEVICE`s, `Group`s, `Base Firewall Template`, and `Allow All Mode` are staged strictly in client memory as reversible `Draft Action`s (with zero database writes or network round-trips until **Publish**, cleared on **Publish**, **Discard**, or closing the browser/app).
- **Publish & Conflict Guard**: Clicking **Publish** (gated on a rendered `firewall`/`ethers` diff or an `Allow All Mode` timer change) sends the queued `operations` to `POST /api/config/publish`, which applies them inside a single Postgres transaction (returning `409 Conflict` while keeping local edits if a referenced entity or permission changed), creates an immutable `Published Config` snapshot (`snapshot_json` of `DEVICE`s, `Group`s, `Base Firewall Template`, and `Allow All Mode` state), and increments the config version. Server-side per-edit draft mutation endpoints return `410 Gone`.
- **Timed `Allow All Mode` Precedence & Auto-Expiry**: See [ADR-0010](adr/0010-timed-allow-all-server-expiry.md). Non-`ADMIN` accounts obey a maximum-wins rule (cannot shorten or turn off an active timer set by a higher role or extend past 3 days for `MEMBER` / 7 days for `MANAGER`), while `ADMIN` can set any duration, toggle indefinite mode, shorten, or turn off anytime. Server polling (`/api/config/version`) and app reads auto-expire due timers (`System (Auto-Expire)`).
- **Config Preview, Diff & Version History**: Compare current client-local draft `firewall` / `ethers` output against the latest (or any historical) `Published Config`, download files, or (for `ADMIN`) **Apply** a previous snapshotted `Published Config` version to restore DB state and immediately publish a new monotonic version.
- **Audit Log**: Records who performed each published operation, account change, simulated sync, version revert, auto-expiration, and publish.

## 6. Router Sync API (`scripts/sync-config.sh` contract)
Preserves the endpoints and SHA-256 checksum contract used by [scripts/sync-config.sh](../scripts/sync-config.sh):
- `GET /api/config/version` — Returns `{ version, hash, rebootRequest }`.
- `GET /api/config/firewall?download=true` — Returns generated `/etc/config/firewall` (`text/plain`).
- `GET /api/config/ethers?download=true` — Returns generated `/etc/ethers` (`text/plain`).
- `POST /api/config/status` — Records `Router Sync Log` status (`applied`, `failed`, `rolled_back`).
- `POST /api/config/heartbeat` — Records `Router Heartbeat` telemetry.
- `POST /api/config/reboot-ack` — Atomically clears a matching non-expired **Reboot Request** before calling `reboot`.
- `POST /api/router/reboot` / `DELETE /api/router/reboot` (`ADMIN` or `MANAGE`-capable `MANAGER`) — Queue or cancel a 10-minute TTL **Reboot Request**.

## 7. User Interface & Design System
- **Theme**: Minimal monochrome dark-mode-first palette (`#0a0a0b` / `#ffffff`) with Dark / Light mode toggle (`src/index.css`).
- **Navigation Shell** (`src/components/AppShell.tsx`):
  - **Desktop**: Fixed left sidebar + sticky top bar with Draft History drawer trigger, `Undo`, `Redo`, `Publish`, and live sync/version indicator.
  - **Mobile**: Sticky top header with Draft History drawer trigger, `Undo`, `Redo`, and `Publish`, paired with a fixed bottom navigation tab bar (with `More` sheet for `ADMIN` routes).
- **Pages (`ADMIN` full set; `MANAGER`/`MEMBER` scoped to assigned `Group`s)**:
  1. **Overview (`DashboardPage`)** — Stats, `Router Heartbeat` status, quick `Group` toggles, recent activity.
  2. **Devices (`DevicesPage`)** — `Group` management (schedule editing for `ADMIN`/`MANAGER`), searchable `DEVICE` table with allow/block toggles, Add/Edit Device modal (live duplicate MAC/name check), and Bulk Import modal.
  3. **Config (`PreviewPage`, `ADMIN`)** — `firewall` and `ethers` tabs comparing Draft vs latest `Published Config`, historical version diff/rollback, a per-version **Diff** modal (`v<prev> → v<curr>`) in the **Versions** tab, and raw download.
  4. **Router (`RouterPage`, `ADMIN`)** — `Router Heartbeat` telemetry, applied config version, `Router Sync Log` history, and `sync-config.sh` setup snippet (2-minute cron).
  5. **Audit Log (`LogsPage`, `ADMIN`)** — Filterable and searchable `Audit Log`.
  6. **Settings (`SettingsPage`, `ADMIN` + `MANAGE` `MANAGER`/`MEMBER`)** — Minimal monochrome **Allow All Mode** card (plain copy, `12-hour AM/PM` times): `ADMIN` gets an Indefinite switch plus `1, 2, 3, 6, 8, 12` hours presets and **Pick a date and time** (`Save to Draft` / `Turn Off`); `MANAGE`-capable `MANAGER` (max 7 days) and `MEMBER` (max 3 days) see *only* the timed controls and receive an inline cap prompt with one-click max selection if exceeding their limit. `Account` invite list & per-`Group` `VIEW`/`MANAGE` permission matrix and `Base Firewall Template` editor remain `ADMIN`-only.
  7. **Account (`ProfilePage`)** — Signed-in Google account info, role & assigned groups, theme preference, local `Sign Out`, and global `Sign Out All Devices`.
- **UX & Input Ergonomics**:
  - **Segmented MAC Input (`MacSegmentInput`)**: 6 two-character hex boxes (`XX:XX:XX:XX:XX:XX`) with auto-advance and backspace-to-previous-box navigation.
  - **Smart Paste**: Parses `ethers`-style lines (`<MAC> <Name>` or `<Name> <MAC>`) or standalone MACs (colon, hyphen, or plain 12-hex) and auto-fills both MAC and Name fields.
  - **Live Duplicate Check**: Debounced check showing `Available` / `Already exists` inline; `ADMIN` sees full match details (`DeviceName in GroupName`), while `MEMBER`s only see `"Already exists in another group"` for `DEVICE`s outside their assigned `Group`s.

## 8. Caching & Performance Architecture
Designed to keep Vercel Serverless and Supabase PostgreSQL fast with **zero external cache infrastructure**:
- **Frontend Client Cache (`localStorage` SWR + In-Memory TTL) & Idle Prefetching (`src/lib/client-cache.ts`, `src/lib/app-context.tsx`, `src/lib/prefetch.ts`, `src/router.tsx`)**:
  - `src/router.tsx` configures TanStack Router with `defaultPreload: 'intent'`, `defaultPreloadDelay: 40`, `defaultPreloadStaleTime: 5_000`, `defaultStaleTime: 0`, and `defaultGcTime: 10m` (cleared on sign-out and `401` via `router.clearCache()` and `clearClientCache()`).
  - `src/lib/app-context.tsx` caches the non-sensitive `{ account, draftState }` session snapshot in `localStorage` (`openwrt_session_cache`, 7-day TTL) so reloads render `AppShell` immediately and run child route loaders in parallel with background `/api/auth/session-status` revalidation.
  - `src/lib/client-cache.ts` pairs an in-memory TTL store (`20s` dashboard, `45s` groups/devices, `30s` config preview, `60s` published versions, `10s` router telemetry, `15s` audit logs & duplicate checks) with `localStorage` persistence (`openwrt_cc:*`, 24h max age) for `dashboard`, `devices`, and `groups` (keeping `admin:*` and `config:*` slices in-memory only), request deduplication, generation-guarded cache writes, and mutation-aware in-place slice patching.
  - `src/lib/firebase.ts` dynamically imports `firebase/app` and `firebase/auth` only during Google sign-in / sign-out to keep the initial client bundle lean, and `src/routes/__root.tsx` loads Google Fonts non-blocking.
  - `src/lib/prefetch.ts` warms role-allowed routes and secondary views during browser idle time (`startIdleWarmup`), pauses briefly after mutations, and prefetches next pagination pages and version snapshots on hover/focus.
- **Instant Client-Local Staging**:
  - `DEVICE`, `Group`, `Base Firewall Template`, and `Allow All Mode` edits update in-memory client state, counts, and previews instantaneously with zero per-edit network round-trips until **Publish** (see [ADR-0008](adr/0008-client-local-draft-staging-and-batch-publish.md)).
- **Backend Micro-Cache, Query Reduction & HTTP `ETag` (`src/server/cache.ts`, `src/server/db.ts`)**:
  - `src/server/cache.ts` caches hot entity/telemetry read queries per `DbClient` with short TTLs (`10s` entities/telemetry, `15s` published metadata) and typed explicit invalidations (`invalidateAccountCache`, `invalidateGroupCache`, `invalidateDeviceCache`, `invalidateSettingsCache`, `invalidatePublishedCache`, `invalidateTelemetryCache`, `invalidateAuditLogCache`), while querying `accounts` + `group_permissions` (including `token_version`) live per authenticated request and keeping `GET /api/config/version`, `/api/config/firewall`, and `/api/config/ethers` metadata reads live against Postgres (`bypassCache: true`) so publishes and account revocations take effect immediately across all serverless instances.
  - Eliminated the N+1 `group_permissions` query in `listAllAccounts` (two parallel queries grouped in memory), batched multi-row `INSERT` / `UPDATE` / `DELETE` operations inside `db.transaction(...)` (`syncMemberGroupPermissions`, `devices.bulk_upsert`, `devices.bulk_delete`, `group.upsert` restoration, and `applyPublishedConfigVersion`) to collapse O(N) sequential round-trips into constant-count queries without moving domain logic into PL/pgSQL stored procedures, and uses lightweight `(version, hash)` metadata projections (`getLatestPublishedMeta`) in `getPublishStatus`, `/api/admin/router`, and `GET /api/config/version`.
  - Caches immutable `Published Config` bodies in server memory keyed by `(version, hash)` for `/api/config/firewall`, `/api/config/ethers`, and preview snapshots.
  - Emits strong `ETag` + `Cache-Control: private, no-cache` + `Vary: Cookie, Authorization` (`304 Not Modified` on `If-None-Match` hit) on read endpoints (`/api/dashboard`, `/api/groups`, `/api/devices`, `/api/config/preview`, `/api/config/version`, `/api/admin/*`).
