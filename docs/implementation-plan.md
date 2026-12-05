# Implementation Plan: OpenWrt User Management

> Grounded in [docs/design-spec.md](design-spec.md), [GLOSSARY.md](../GLOSSARY.md), [ADR-0001](adr/0001-tech-stack-and-auth.md), and [ADR-0002](adr/0002-draft-publish-config-model.md).

## Phase 1: Project Scaffolding & Core Tooling
1. **Initialize Next.js (App Router, TypeScript, Tailwind CSS)** at the repository root (keeping `example/`, `docs/`, `GLOSSARY.md`, `CLAUDE.md`).
2. **Install dependencies**:
   - Database: `prisma`, `@prisma/client`
   - Auth: `firebase`, `firebase-admin`
   - UI & Icons: `lucide-react`, `diff` (for Config Preview & Diff), `clsx`, `tailwind-merge`
   - Testing: `vitest` (for unit/integration tests on config generation, MAC/name sanitization, RBAC, and undo/redo)
3. **Environment template (`.env.example`)**:
   - `DATABASE_URL` / `DIRECT_URL` (Supabase Postgres)
   - `ROUTER_SECRET` (Bearer token for `sync-config.sh`)
   - `ADMIN_EMAIL` (auto-bootstraps initial `ADMIN` account)
   - `NEXT_PUBLIC_FIREBASE_*` (client config) and `FIREBASE_SERVICE_ACCOUNT_KEY` (or `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` for `firebase-admin`)
4. **UI Design System**: Run `ui-ux-pro-max` (`search.py`) to generate the dark-mode-first + light-mode SaaS token palette and component guidelines in `src/app/globals.css`.

---

## Phase 2: Database Schema (Prisma + Supabase Postgres)
Create `prisma/schema.prisma` with:
- **`Account`**: `id`, `email` (unique), `firebaseUid` (nullable until first sign-in), `name`, `avatarUrl`, `role` (`ADMIN` | `MEMBER`), `status` (`ACTIVE` | `DISABLED`), timestamps.
- **`GroupPermission`**: `id`, `accountId`, `groupId`, `permission` (`VIEW` | `MANAGE`), unique `(accountId, groupId)`.
- **`Group`**: `id`, `name` (unique), `description`, `enabled` (boolean), optional schedule fields (`startDate`, `stopDate`, `startTime`, `stopTime`, `weekdays` string array/CSV), timestamps.
- **`Device`**: `id`, `mac` (unique, normalized `AA:BB:CC:DD:EE:FF`), `name` (unique, sanitized `ethers` name), `enabled` (boolean), `groupId` (nullable FK → `Group`, `onDelete: SetNull`), timestamps.
- **`RouterSettings`**: singleton row (`id = 1`) storing `baseFirewallTemplate` (text), `allowAllMode` (boolean), `hasUnpublishedChanges` (boolean).
- **`DraftAction`** (DB-backed Undo/Redo stack): `id`, `seq` (auto-increment), `actorId` (`Account`), `actionType`, `summary`, `inversePayload` (JSON), `forwardPayload` (JSON), `undone` (boolean), `createdAt`. Cleared on `Publish`.
- **`PublishedConfig`**: `id`, `version` (auto-incrementing int), `hash` (SHA-256 of combined `firewall` + `ethers`), `firewallText`, `ethersText`, `publishedById` (`Account`), `createdAt`.
- **`RouterSyncLog`**: `id`, `version`, `status` (`applied` | `failed` | `rolled_back`), `error`, `createdAt`.
- **`RouterHeartbeat`**: `id`, `uptime`, `openwrtVersion`, `configVersion`, `cpuUsage`, `memoryUsage`, `diskFree`, `wanStatus`, `clientCount`, `lastError`, `createdAt`.
- **`AuditLog`**: `id`, `actorId` (`Account`), `action`, `targetType`, `targetId`, `details` (JSON), `createdAt`.

---

## Phase 3: Domain Logic, Config Generator & Auth
1. **Normalization & Validation (`src/lib/validators.ts`)**:
   - MAC parser/normalizer supporting `AA:BB:CC:DD:EE:FF`, `AA-BB-CC-DD-EE-FF`, `AABBCCDDEEFF`, and `<MAC> <Name>` paste lines.
   - `ethers` name sanitizer (spaces → `_`, strip invalid chars, non-empty).
2. **Config Generator (`src/lib/config-generator.ts`)**:
   - Generates `/etc/ethers` (`<MAC> <Name>` sorted deterministically).
   - Generates `/etc/config/firewall`:
     - Starts with `Base Firewall Template`.
     - Emits one `config rule` (`target 'ACCEPT'`, `list proto 'all'`) per enabled `Group` that has ≥ 1 allowed `DEVICE`, named after the `Group`, with `list src_mac` entries and optional `start_date`, `stop_date`, `start_time`, `stop_time`, `weekdays`, and `option utc_time '0'`.
     - **Safety**: Omits any `Group` with 0 allowed `DEVICE`s or `enabled = false`.
     - Emits `'Allow Ungrouped'` rule if ≥ 1 `Ungrouped` `DEVICE` is allowed.
     - Appends `config forwarding` (`lan` → `wan`) if `Allow All Mode` is enabled.
   - Computes combined SHA-256 `hash` for `version` comparison.
3. **Auth & RBAC Middleware (`src/lib/auth.ts`)**:
   - Verifies Firebase ID token from `Authorization: Bearer <token>` header or `HttpOnly` session cookie (`firebase-admin`).
   - Enforces invite-only allowlist (`Account` table + `ADMIN_EMAIL` bootstrap): rejects unknown emails with `403`.
   - Helper functions: `requireAdmin(account)`, `getAccessibleGroupIds(account)`, `canManageGroup(account, groupId)`.
   - Router auth helper: `requireRouterSecret(req)` checking `Authorization: Bearer <ROUTER_SECRET>`.

---

## Phase 4: REST / JSON API Routes (Web + Future Android App)
- **Auth**:
  - `POST /api/auth/session` (verify Firebase ID token, set `HttpOnly` cookie, return `Account` + `GroupPermission`s)
  - `POST /api/auth/logout`
  - `GET /api/me` (current `Account`, role, assigned `Group`s — works with Bearer token for mobile)
- **Devices & Groups (with RBAC filtering + Draft Undo/Redo)**:
  - `GET/POST /api/groups`, `PATCH/DELETE /api/groups/[id]` (schedules, enable/disable, rename)
  - `GET/POST /api/devices`, `PATCH/DELETE /api/devices/[id]` (toggle, edit, move group)
  - `POST /api/devices/check-duplicate` (live check for `mac` and `name`, privacy-safe for `MEMBER`s)
  - `POST /api/devices/bulk-import` (batch `<MAC> <Name>` into a target `Group` with per-line duplicate/validation report)
- **Draft, Undo/Redo, Preview & Publish**:
  - `GET /api/config/preview` (draft `firewall` & `ethers` + diff against latest `Published Config`)
  - `POST /api/config/undo` & `POST /api/config/redo`
  - `POST /api/config/publish` (creates `PublishedConfig`, clears `DraftAction`s, writes `AuditLog`)
- **Admin Endpoints (`ADMIN`-only)**:
  - `GET/POST/PATCH/DELETE /api/admin/accounts` (invite Gmail, set role, assign `GroupPermission`s)
  - `GET/PATCH /api/admin/settings` (`Base Firewall Template`, `Allow All Mode`)
  - `GET /api/admin/logs` (`AuditLog` pagination)
  - `GET /api/admin/router` (latest `RouterHeartbeat` + `RouterSyncLog` history)
- **OpenWrt Router Sync Endpoints (`ROUTER_SECRET` Bearer auth, exact `sync-config.sh` contract)**:
  - `GET /api/config/version` → `{ version, hash }`
  - `GET /api/config/firewall?download=true` → `text/plain`
  - `GET /api/config/ethers?download=true` → `text/plain`
  - `POST /api/config/status` → records `RouterSyncLog`
  - `POST /api/config/heartbeat` → records `RouterHeartbeat`

---

## Phase 5: SaaS Web UI (`ui-ux-pro-max`)
1. **App Shell**:
   - Dark-mode-first theme with Dark/Light toggle (`localStorage` + CSS variables).
   - Desktop left sidebar + Mobile bottom navigation bar.
   - Sticky top Draft/Publish bar (`Unpublished changes` badge, `Undo`, `Redo`, `Preview Diff`, `Publish`, and live Router Sync status pill).
2. **Pages**:
   - **Login**: Google Sign-In via Firebase Auth (`signInWithPopup`), clear error message if email is not invited.
   - **Dashboard** (`/`): Summary cards (allowed/blocked `DEVICE`s, active `Group`s, router status/version), quick group toggles, recent activity.
   - **Devices & Groups** (`/devices`): Group cards/tabs with schedule badges & bulk toggles; searchable/filterable `DEVICE` table; Add/Edit Device modal featuring **6-box auto-advancing MAC input**, **Paste** button (`<MAC> <Name>`), and **live duplicate MAC/name feedback**; Bulk Import modal.
   - **Config Preview & Diff** (`/preview`): `firewall` & `ethers` tabs with unified/side-by-side diff vs latest `Published Config` and download buttons.
   - **Router & Syncs** (`/router`, `ADMIN`): Telemetry cards (uptime, CPU, memory, WAN, OpenWrt version), sync/rollback log table, `sync-config.sh` setup snippet.
   - **Admin Logs** (`/logs`, `ADMIN`): Filterable `AuditLog` timeline.
   - **Settings** (`/settings`, `ADMIN`): `Account` invites & per-`Group` `VIEW`/`MANAGE` matrix, `Base Firewall Template` editor, `Allow All Mode` toggle.
   - **Profile** (`/profile`): Signed-in Google profile, role & assigned `Group`s, theme switch, sign out.

---

## Phase 6: Router Script & Verification
1. Copy/adapt [example/sync-config.sh](../example/sync-config.sh) into `scripts/sync-config.sh` (ensuring `status` & `heartbeat` payloads match our API routes cleanly).
2. Write Vitest unit tests for:
   - MAC normalization, `ethers` name sanitization, smart paste parser
   - Firewall UCI generator (per-group rules, empty-group omission safety, schedules + `utc_time '0'`, `Allow Ungrouped`, `Allow All Mode`)
   - RBAC scoping (`ADMIN` vs `MEMBER` `VIEW`/`MANAGE`) and duplicate privacy
   - Draft Undo/Redo & Publish state transitions
3. Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` to verify zero errors before handoff.
