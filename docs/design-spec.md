# OpenWrt User Management — Design Specification

> Status: Confirmed & aligned with implemented codebase (plus explicitly marked planned enhancements). See [GLOSSARY.md](../GLOSSARY.md) for canonical terms and [docs/adr/](adr/) for architectural decisions.

## 1. Problem & Goal
Managing per-MAC internet access on OpenWrt via LuCI or SSH (`/etc/config/firewall` + `/etc/ethers`) is slow and error-prone. This project provides a **Vercel-hosted web panel** (and mobile-ready REST API) where `ADMIN` and authorized `MEMBER` accounts can manage `DEVICE`s, `Group`s, and time restrictions, preview/undo/redo `Draft Action`s, and **Publish** versioned `firewall` and `ethers` configs for the OpenWrt router to poll and apply automatically.

## 2. Tech Stack & Architecture
- **Target Framework (Decided — see [ADR-0003](adr/0003-tanstack-start-pg-and-cert-auth.md))**: **TanStack Start** (React 19, TypeScript, TanStack Router, Vite 6, Tailwind CSS v4, Lucide Icons) deployed via Nitro/Vercel Serverless, using TanStack Start server functions/routes while preserving REST endpoints (`/api/config/*` and Bearer-authed `/api/*` for mobile clients).
- **Current Implementation (Pending Migration)**: React 19 + Vite 6 SPA (`src/`) paired with an Express 4 API (`src/server/api.ts`, `src/server/app.ts`) wrapped for Node (`server.ts`) and Vercel Serverless (`api/index.ts`, `vercel.json`).
- **Database**: PostgreSQL on Supabase via `pg.Pool` (`src/server/db.ts`) using raw parameterized SQL (`translatePlaceholders`) compatible with Supavisor Transaction Mode (port `6543`) and RLS lockdown (`supabase/migrations/0001_initial_schema.sql`).
- **User Auth**: Firebase Auth (Google OAuth on client via `src/lib/firebase.ts`, with built-in default fallback keys for `REDACTED_FIREBASE_PROJECT_ID` when `VITE_FIREBASE_*` env vars are omitted). Server verifies RS256 Firebase ID tokens against Google's public X.509 certificates (`src/server/firebase-verify.ts`) and issues `HttpOnly`, `Secure`, `SameSite=None`, `Partitioned` HMAC-SHA256 `owrt_session` cookies (`src/server/auth.ts`). Protected routes also accept `Authorization: Bearer <token>` (both server HMAC session tokens and 3-segment RS256 Firebase ID tokens) for mobile/API clients.
- **Router Auth**: Static `Authorization: Bearer <ROUTER_SECRET>` for `/api/config/*` router sync endpoints.

## 3. Accounts, RBAC & Account Deletion
- **Invite-only & Bootstrap Admins**: Unknown Google emails not pre-added by an `ADMIN` are rejected on login (`403`). On startup and in `0001_initial_schema.sql`, `ensureBootstrapAdmin` ensures `ADMIN_EMAIL` (if configured) plus the pre-seeded bootstrap addresses (`internetopenwrt@gmail.com` and `rezwanahmedratul007@gmail.com`) exist as active `ADMIN` accounts.
- **`ADMIN`**:
  - Full access to all `Group`s and `Ungrouped` `DEVICE`s.
  - Manage `Account` invites, roles, status (`ACTIVE`/`DISABLED`), and per-`Group` `Group Permission`s (`VIEW` / `MANAGE`).
  - Edit `Base Firewall Template`, toggle `Allow All Mode`, view `Audit Log`, view `Router Heartbeat` / `Router Sync Log` status (and run `POST /api/admin/router/simulate-sync`), undo/redo any unpublished `Draft Action`, and `Publish`.
- **`MEMBER`**:
  - Sees **only** `Group`s explicitly assigned to them via `Group Permission`.
  - **`VIEW`**: Read-only view of assigned `Group`s and their `DEVICE`s.
  - **`MANAGE`**: Can toggle allow/block, add/edit/remove/bulk-import `DEVICE`s in assigned `Group`s, undo/redo their own unpublished `Draft Action`s, and `Publish`.
- **Account Deletion (`DELETE /api/admin/accounts/:id`)**:
  - *Current behavior*: Blocks self-deletion (`400`) and blocks deleting any `Account` that authored a `Published Config` (`409`); deletes `group_permissions`, `draft_actions`, and `audit_logs` via `ON DELETE CASCADE`.
  - *Planned update*: Require UI confirmation before deletion, enforce the last-active-`ADMIN` guard on `DELETE` as well as `PATCH`, and allow deleting any non-self `Account` (both `MEMBER` and secondary `ADMIN`, including accounts that authored `Published Config`s) while preserving history via `ON DELETE SET NULL` and author label snapshots (`actor_label` / `published_by_label`) on `audit_logs`, `published_configs`, and `draft_actions` (allowing `ADMIN` to undo/redo orphaned `Draft Action`s).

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

## 5. Draft, Undo/Redo, Publish & Audit Log
- All edits mutate the DB draft state and record a reversible `Draft Action` in the DB-backed Undo/Redo stack (`draft_actions`).
- Clicking **Publish** creates an immutable `Published Config` snapshot, increments the config version, and resets the draft Undo/Redo stack.
- **Bulk Import**: UI supports dry-run validation and importing multiple `<MAC> <Name>` lines into a `Group` (or `Ungrouped` for `ADMIN`).
- **Config Preview & Diff**: Compare current draft `firewall` / `ethers` output against the latest `Published Config` (unified, split, raw draft, or published view) + download.
- **Audit Log**: Records who performed each mutation, undo/redo, account change, simulated sync, and publish.

## 6. Router Sync API (`scripts/sync-config.sh` contract)
Preserves the endpoints and SHA-256 checksum contract used by [scripts/sync-config.sh](../scripts/sync-config.sh) (reference static fixtures remain in `example/`):
- `GET /api/config/version` — Returns `{ version, hash }`.
- `GET /api/config/firewall?download=true` — Returns generated `/etc/config/firewall` (`text/plain`).
- `GET /api/config/ethers?download=true` — Returns generated `/etc/ethers` (`text/plain`).
- `POST /api/config/status` — Records `Router Sync Log` status (`applied`, `failed`, `rolled_back`).
- `POST /api/config/heartbeat` — Records `Router Heartbeat` telemetry.
- `POST /api/admin/router/simulate-sync` (`ADMIN` session auth) — Simulates an `applied` sync log + `Router Heartbeat` for UI verification without a physical router.

## 7. User Interface & Design System
- **Theme**: Minimal monochrome dark-mode-first palette (`#0a0a0b` / `#ffffff`) with Dark / Light mode toggle (`src/index.css`).
- **Navigation Shell** (`src/components/AppShell.tsx`):
  - **Desktop**: Fixed left sidebar + top bar with `Undo`, `Redo`, `Publish`, and live sync/version indicator.
  - **Mobile**: Bottom navigation tab bar (with `More` sheet for `ADMIN` routes) + floating thumb-zone draft action bar when unpublished changes or undo/redo exist.
- **Pages (`ADMIN` full set; `MEMBER` scoped to assigned `Group`s)**:
  1. **Overview (`DashboardPage`)** — Stats, `Router Heartbeat` status, quick `Group` toggles, recent activity.
  2. **Devices (`DevicesPage`)** — `Group` management (with schedule editor), searchable `DEVICE` table with allow/block toggles, Add/Edit Device modal (live duplicate MAC/name check), and Bulk Import modal.
  3. **Config (`PreviewPage`)** — `firewall` and `ethers` tabs comparing Draft vs latest `Published Config` + raw download.
  4. **Router (`RouterPage`, `ADMIN`)** — `Router Heartbeat` telemetry, applied config version, `Router Sync Log` history, `Simulate Sync` button, and `sync-config.sh` setup snippet.
  5. **Audit Log (`LogsPage`, `ADMIN`)** — Filterable and searchable `Audit Log`.
  6. **Settings (`SettingsPage`, `ADMIN`)** — `Allow All Mode` toggle, `Account` invite list & per-`Group` `VIEW`/`MANAGE` permission matrix, and `Base Firewall Template` editor.
  7. **Account (`ProfilePage`)** — Signed-in Google account info, role & assigned groups, theme preference, sign out.
- **UX & Input Ergonomics**:
  - **Segmented MAC Input (`MacSegmentInput`)**: 6 two-character hex boxes (`XX:XX:XX:XX:XX:XX`) with auto-advance and backspace-to-previous-box navigation.
  - **Smart Paste**: Parses `ethers`-style lines (`<MAC> <Name>` or `<Name> <MAC>`) or standalone MACs (colon, hyphen, or plain 12-hex) and auto-fills both MAC and Name fields.
  - **Live Duplicate Check**: Debounced check showing `Available` / `Already exists` inline; `ADMIN` sees full match details (`DeviceName in GroupName`), while `MEMBER`s only see `"Already exists in another group"` for `DEVICE`s outside their assigned `Group`s.

## 8. Caching & Performance Architecture *(Planned)*
Designed to keep Vercel Serverless and Supabase PostgreSQL fast with **zero external cache infrastructure**:
- **Frontend In-Memory SWR Cache (TanStack Router Loaders)**:
  - Leverage TanStack Router's built-in in-memory loader cache (`staleTime` of `15s` for standard views, `5s` for `Router` telemetry, plus `gcTime` cleared on sign-out / tab reload so sensitive MAC addresses and account emails are never stored in `localStorage`/`sessionStorage`).
  - Renders cached routes immediately (`<10ms`) on tab switches, preloads on intent/hover, revalidates silently in the background when stale or on window refocus, deduplicates concurrent requests, and invalidates affected routes (`router.invalidate()`) immediately on local mutations, `Undo`, `Redo`, and `Publish`.
- **Optimistic UI**:
  - Instant switch updates and local count adjustments on `DEVICE` and `Group` toggles without triggering full `loadData()` refetches, rolling back with an error toast if the API request fails.
- **Backend Query Reduction & HTTP `ETag`**:
  - Eliminate the N+1 `group_permissions` query in `listAllAccounts`.
  - Use lightweight `(version, hash)` metadata projection (`getLatestPublishedMeta`) in `getDraftStateSummary` and `GET /api/config/version` instead of loading full `firewall_text`/`ethers_text` columns.
  - Cache immutable `Published Config` bodies in server memory keyed by `(version, hash)` for `/api/config/firewall`, `/api/config/ethers`, and preview snapshots, while keeping `GET /api/config/version` live against Postgres so publishes are visible to the router immediately across all serverless instances.
  - Return strong `ETag` + `Cache-Control: private, no-cache` + `Vary: Cookie, Authorization` (`304 Not Modified` on match) on read endpoints (`/api/dashboard`, `/api/groups`, `/api/devices`, `/api/config/preview`, `/api/config/version`).
