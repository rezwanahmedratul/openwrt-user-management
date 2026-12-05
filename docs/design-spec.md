23. # OpenWrt User Management — Design Specification

> Status: Confirmed. See [GLOSSARY.md](../GLOSSARY.md) for canonical terms and [docs/adr/](adr/) for architectural decisions.

## 1. Problem & Goal
Managing per-MAC internet access on OpenWrt via LuCI or SSH (`/etc/config/firewall` + `/etc/ethers`) is slow and error-prone. This project provides a **Vercel-hosted web panel** (and mobile-ready REST API) where `ADMIN` and authorized `MEMBER` accounts can manage `DEVICE`s, `Group`s, and time restrictions, preview/undo/redo draft changes, and **Publish** versioned `firewall` and `ethers` configs for the OpenWrt router to poll and apply automatically.

## 2. Tech Stack & Architecture
- **Frontend & API**: Next.js (App Router), TypeScript, Tailwind CSS on Vercel free tier.
- **Database**: PostgreSQL on Supabase via Prisma ORM.
- **User Auth**: Firebase Auth (Google OAuth). Web uses Firebase Client SDK + `firebase-admin` verification; future native Android app (Kotlin/Flutter/Rust) sends `Authorization: Bearer <firebase-id-token>` to the same `/api/...` routes.
- **Router Auth**: Static `Authorization: Bearer <ROUTER_SECRET>` for `/api/config/*` endpoints.

## 3. Accounts & RBAC
- **Invite-only**: Unknown Google emails not pre-added by an `ADMIN` (or matching `ADMIN_EMAIL`) are rejected on login.
- **`ADMIN`**:
  - Full access to all `Group`s and `Ungrouped` `DEVICE`s.
  - Manage `Account` invites and per-`Group` permissions (`VIEW` / `MANAGE`).
  - Edit `Base Firewall Template`, toggle `Allow All Mode`, view `Audit Log`, view router sync status, undo/redo any unpublished draft step, and `Publish`.
- **`MEMBER`**:
  - Sees **only** `Group`s explicitly assigned to them.
  - **`VIEW`**: Read-only view of assigned `Group`s and their `DEVICE`s.
  - **`MANAGE`**: Can toggle allow/block, add/edit/remove/bulk-import `DEVICE`s in assigned `Group`s, undo/redo their own unpublished draft steps, and `Publish`.

## 4. Domain Rules & Config Generation
- **`DEVICE`**:
  - Unique MAC address (normalized format, e.g., uppercase `AA:BB:CC:DD:EE:FF`).
  - Unique `ethers` name (auto-sanitized: spaces → `_`, valid hostname chars only). No phone number.
  - Live + server-side duplicate check for both MAC address and name.
  - Belongs to at most one `Group` (`Ungrouped` = `ADMIN`-only).
- **`Group`**:
  - Named collection of `DEVICE`s with an enabled/disabled state and optional OpenWrt schedule:
    - `start_date` (`YYYY-MM-DD`), `stop_date` (`YYYY-MM-DD`)
    - `start_time` (`HH:MM`), `stop_time` (`HH:MM`)
    - `weekdays` (`Mon`–`Sun`)
    - Emits `option utc_time '0'` when time/date restrictions are set so the router uses local time.
- **Generated `/etc/config/firewall`**:
  - Starts with `Base Firewall Template`.
  - Appends one `config rule` (`target 'ACCEPT'`) per active `Group` named after the `Group`, containing `list src_mac` for each allowed `DEVICE` in that `Group` + any schedule options.
  - **Safety rule**: Any `Group` with 0 allowed `DEVICE`s (or disabled) is **omitted** (never emits an `ACCEPT` rule without `src_mac`).
  - Allowed `Ungrouped` `DEVICE`s are placed into a single `'Allow Ungrouped'` rule (also omitted if empty).
  - If `Allow All Mode` is ON, appends `config forwarding` (`lan` → `wan`).
- **Generated `/etc/ethers`**:
  - `<MAC> <Sanitized_Name>` lines sorted deterministically.

## 5. Draft, Undo/Redo, Publish & Audit Log
- All edits mutate the DB draft state and record a reversible step in the DB-backed Undo/Redo stack.
- Clicking **Publish** creates an immutable `Published Config` snapshot, increments the config version, and resets the draft Undo/Redo stack.
- **Bulk Import**: UI allows pasting/entering multiple MAC + name pairs and assigning them to a `Group` (no day-one auto-seeding from `example/`).
- **Config Preview & Diff**: Compare current draft `firewall` / `ethers` output against the latest `Published Config`.
- **Audit Log**: Records who performed each mutation/publish and when.

## 6. Router Sync API (`example/sync-config.sh` contract)
Preserves the exact endpoints and behavior expected by `example/sync-config.sh`:
- `GET /api/config/version`
- `GET /api/config/firewall?download=true`
- `GET /api/config/ethers?download=true`
- `POST /api/config/status`
- `POST /api/config/heartbeat`

## 7. User Interface & Design System
- **Design System**: Generated and guided by **UI UX Pro Max** (`ui-ux-pro-max`) for a clean, modern, premium SaaS dashboard.
- **Theme**: Dark-mode-first with a Dark / Light mode toggle.
- **Navigation Shell**:
  - **Desktop**: Left sidebar navigation.
  - **Mobile**: Bottom navigation bar.
  - **Sticky Draft/Publish Bar**: Shows `Unpublished changes` badge, `Undo`, `Redo`, `Preview Diff`, `Publish`, and live Router Sync status pill.
- **Pages (`ADMIN` full set; `MEMBER` scoped to assigned `Group`s)**:
  1. **Dashboard** — Overview stats, router status, quick group toggles, recent activity.
  2. **Devices & Groups** — Group management (with schedule editor: `start_date`, `stop_date`, `start_time`, `stop_time`, `weekdays`), searchable `DEVICE` table with allow/block toggles, Add Device modal (live duplicate MAC/name check), and Bulk Import modal.
  3. **Config Preview & Diff** — `firewall` and `ethers` tabs comparing Draft vs latest `Published Config` + raw download.
  4. **Router & Syncs** (`ADMIN`) — Heartbeat telemetry, applied config version, deploy/rollback history, `sync-config.sh` setup guide.
  5. **Admin Logs** (`ADMIN`) — Full `Audit Log` of mutations and publishes.
  6. **Settings** (`ADMIN`) — `Account` invite list & per-`Group` `VIEW`/`MANAGE` permissions, `Base Firewall Template` editor, global `Allow All Mode` toggle.
  7. **Profile** — Signed-in Google account info, role & assigned groups, theme preference, sign out.
- **UX & Input Ergonomics**:
  - **Segmented MAC Input**: 6 two-character hex boxes (`XX:XX:XX:XX:XX:XX`) with auto-advance on 2 valid hex chars and backspace-to-previous-box navigation.
  - **Smart Paste**: Dedicated **Paste** button (and direct paste into MAC boxes) that parses `ethers`-style lines (`<MAC> <Name>`) or standalone MACs (colon, hyphen, or plain 12-hex) and auto-fills both the 6 MAC boxes and the Name field.
  - **Live Duplicate Check**: Triggers automatically once the 6th MAC block is completed and while typing the `DEVICE` name (debounced), showing inline `Available` / `Already exists` feedback and preventing duplicate submission. `ADMIN` sees full match details (`DeviceName in GroupName`), while `MEMBER`s only see `"Already exists in another group"` for `DEVICE`s outside their assigned `Group`s.
  - **Search & Quick Filtering**: Global/table search bar (by name, MAC, or `Group`) plus status filter pills (`All`, `Allowed`, `Blocked`).
