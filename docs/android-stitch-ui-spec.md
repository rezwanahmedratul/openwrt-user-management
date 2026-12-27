# OpenWrt Access — Android UI/UX Design Brief (Google Stitch)

Design a modern, high-craft **Android mobile app** (`OpenWrt Access`) using **Material 3** principles. The app lets network operators remotely manage per-device internet access on an OpenWrt router through a self-hosted control panel.

---

## 1. Visual Identity & Design System

### Aesthetic Direction
A **calm, precision network-engineering utility** (inspired by Linear, Tailscale, and Vercel). High contrast, generous whitespace, clean visual hierarchy, crisp hairline borders instead of heavy shadows, and instant visual scannability for status, versions, and device states.

### Color System
Support **Dark Mode** (primary), **Light Mode**, and **System** (do not use Android wallpaper dynamic colors):

| Role | Dark Mode | Light Mode | Usage |
| :--- | :--- | :--- | :--- |
| **Background (`canvas`)** | `#0A0A0B` | `#F7F7F8` | Screen background |
| **Card / Bar (`surface`)** | `#121214` | `#FFFFFF` | Cards, bars, sheets, dialogs |
| **Elevated (`surface2`)** | `#1A1A1E` | `#F0F0F2` | Subtle pills, avatars, diff hunks, banners |
| **Borders (`hairline`)** | `rgba(255,255,255, 0.08)` | `rgba(10,10,12, 0.08)` | 1dp card/section dividers |
| **Strong Border** | `rgba(255,255,255, 0.16)` | `rgba(10,10,12, 0.17)` | Inputs & active outlines |
| **Primary Text (`ink`)** | `#F5F5F7` | `#0A0A0C` | Headings & primary copy |
| **Secondary Text** | `#A1A1AA` | `#52525B` | Labels & metadata |
| **Muted Text** | `#94949E` | `#5C5C66` | Captions & timestamps |
| **Primary CTA (`accent`)** | `#F5F5F7` (text `#0A0A0B`) | `#0A0A0C` (text `#FFFFFF`) | Primary buttons & brand badge |
| **Success / Online** | `#4ADE80` | `#15803D` | Allowed, online, applied, diff `+` |
| **Warning / Draft** | `#FBBF24` | `#B45309` | Unpublished draft, Allow All ON, rolled back |
| **Danger / Offline** | `#F87171` | `#B91C1C` | Destructive actions, offline, failed, diff `-` |

### Typography & Component Rules
- **UI Font**: `Plus Jakarta Sans` (with tabular numerals on counters/metrics).
- **Technical Font**: `IBM Plex Mono` for MAC addresses (`AA:BB:CC:DD:EE:FF`), device hostnames (`Living_Room_TV`), config versions/hashes (`v14 · Draft (3)`), server URLs, code diffs, and templates.
- **Avatars**: Google `avatarUrl` profile photos cached via OkHttp with `InitialsAvatar` circular monograms (e.g., `RA`) as fallback.
- **Scope Exclusions**: No camera MAC/QR scanner and no home-screen widgets.
- **Feedback**: Pull-to-refresh on primary screens, clear empty/loading/error states, and concise snackbars after actions.

---

## 2. User Roles & Permissions

The UI adapts dynamically to three invite-only roles:
1. **`ADMIN`**: Full access to all screens, all `Group`s, `Ungrouped` devices, `Draft History`, `Undo`/`Redo` (any action), `Publish`, `Config`, `Router`, `Audit Log`, and `Settings` (including Indefinite + unlimited timed `Allow All Mode`, accounts, and template).
2. **`MANAGER`**: Sees only assigned `Group`s (no `Ungrouped`, no `Config`/`Router`/`Audit Log`). When granted `MANAGE`, can edit devices and group metadata/schedules, access `Settings` (timed `Allow All Mode` up to 7 days only), `Undo`/`Redo` own actions, and `Publish`.
3. **`MEMBER`**: Same visibility as `MANAGER`, and when granted `MANAGE` can manage devices, access `Settings` (timed `Allow All Mode` up to 3 days only), and `Publish`, but **cannot** create, edit, delete, or toggle `Group`s. (`VIEW`-only accounts have no `Settings` access.)

---

## 3. App Shell & Persistent Draft Workflow

Every configuration change is **staged as a Draft Action** before being **Published** to the router as an immutable version (`v1`, `v2`, ...).

### Persistent Shell (Authenticated)
- **Top Header**:
  - Current screen title + live version/sync status (`v14 · Synced` vs `v14 · Draft (3)` in amber).
  - **Draft Controls** (visible only if the user can publish and local `Draft Action`s exist): `Draft History`, `Undo`, `Redo`, and `Publish` (shown when rendered `firewall`/`ethers` or `Allow All Mode` timer changes exist). Design these so they feel clean, spacious, and one-handed—never cramped.
- **Bottom Navigation**:
  - **`ADMIN`**: `Home` (Overview), `Devices`, `Config`, `More` (opens access to `Router`, `Audit Log`, `Settings`, `Account`).
  - **`MANAGER` & `MEMBER` (`MANAGE`)**: `Home` (Overview), `Devices`, `Settings`, `Account`.
  - **`MANAGER` & `MEMBER` (`VIEW`-only)**: `Home` (Overview), `Devices`, `Account`.
- **Draft History Sheet**: List of client-local `Draft Action`s showing sequence `#seq` (or `Undone` badge), summary, and a confirmation-gated `Discard` action, plus an empty state.
- **Publish Confirmation Dialog**: Shows pending draft count + an explicit warning banner if `Allow All Mode` is currently ON.

---

## 4. Screens & Functional Details

### A. Onboarding Flow (2 Screens)
1. **Connect to Server Instance**:
   - App brand mark (`OpenWrt Access`) + headline: *Connect to Server Instance*.
   - Server Instance URL text input (e.g., `https://your-panel.server.com`), `Continue` button with loading state, inline error banner, and footer note (*BYO-Server · HTTPS enforced*).
2. **Sign In**:
   - Connected server hostname pill with lock icon + `Change server` action.
   - Optional alert banner (e.g., session expired, revoked, or signed out of all devices).
   - `Continue with Google` primary CTA + short explanation that it opens the server's Google sign-in + inline error banner.

---

### B. Overview (`Home` — All Roles)
- **Allow All Mode Alert** (when ON): Prominent warning banner noting that all LAN devices currently have WAN access, including the `12-hour AM/PM` expiration time when timed.
- **KPI Stat Cards**: `Allowed` count, `Blocked` count, `Groups` (`active/total`), and (`ADMIN` only) tappable `Ungrouped` count (highlighted amber if > 0; taps jump to Devices filtered to `Ungrouped`).
- **Router Heartbeat Card** (all roles):
  - `Online` / `Offline` status pill.
  - Sync comparison (`Applied v12` vs `Published v14`, highlighting if behind) + last-seen time.
  - Telemetry summary: WAN status, uptime, active DHCP lease count (or empty state if no heartbeat yet).
- **Groups Quick Controls**:
  - Cards showing group name, `allowed/total` ratio, optional schedule summary (e.g., `Mon–Fri · 08:00–22:00`), `View` action (opens Devices filtered to that group), and quick Enable/Disable switch (interactive only for `ADMIN` or `MANAGER` with `MANAGE` permission).
- **Recent Activity (`ADMIN` only)**: Up to 6 recent audit entries (`action`, relative time, `actor · target type`).

---

### C. Devices & Groups (`Devices` — All Roles)
- **Top Actions** (role-gated): `+ Device`, `Bulk Import`, and (`ADMIN` only) `+ Group`.
- **Search & Filters**:
  - Search bar (`name`, `MAC`, or `group`) with clear button.
  - Horizontal `Group` filter chips (`All (N)`, `ADMIN`-only `Ungrouped (N)`, and each visible `Group (N)`).
  - Status filter pills (`Any`, `Allowed`, `Blocked`).
- **Selected Group Banner** (when a specific group chip is active): Group name, description, schedule summary (`No schedule restrictions` if none), plus `Edit` (`ADMIN` / `MANAGE` Manager) and `Delete` (`ADMIN` only) actions.
- **Device List**:
  - Each card shows device name, monospace MAC (`AA:BB:CC:DD:EE:FF`), group badge (`Ungrouped` if none), clear Allowed/Blocked visual indicator + switch, and Edit / Delete actions (when manageable).
  - Empty state when no devices match.
- **Modals / Bottom Sheets**:
  - **Add / Edit Device Sheet**:
    - **6-Segment MAC Input** (`00:00:00:00:00:00` split into 6 hex boxes with auto-advance and Smart Paste for `<MAC> <Name>` lines) + quick-paste support.
    - Live duplicate check feedback for both MAC and Name (`Available` vs `Already exists...`).
    - **Device Name** input with live sanitized preview (`Saved as: Sanitized_Name`, spaces → `_`).
    - **Group** selector chips + **Allow Internet Access** switch + Save CTA.
  - **New / Edit Group Sheet**: Name, optional description, Enabled switch, and optional **Local-Time Schedule** (`Start/Stop HH:MM`, `Start/Stop YYYY-MM-DD`, weekday selector `Mon`–`Sun`).
  - **Bulk Import Sheet**: `Pick File` button + multi-line `<MAC> <Name>` paste box, target Group chips, `Allow imported devices` switch, `Validate` (dry-run report showing valid vs skipped lines), and `Import` CTA.
  - **Delete Device / Delete Group Dialogs**: Confirmation noting changes can be undone before publishing (and noting group deletion moves devices to `Ungrouped`).

---

### D. Config Preview & Versions (`Config` — `ADMIN` only)
- **3-Tab Switcher**: `Firewall` | `Ethers` | `Versions`.
- **`Firewall` & `Ethers` Views**:
  - Mode toggle: `Diff` (unified diff vs latest published) | `Draft` | `Live`.
  - Quick export actions: `Copy`, `Share`, `Download`.
  - Scrollable monospace code viewer with line numbers; in `Diff` mode show dual line numbers, `+`/`-` color-coded rows, and collapsed unchanged hunk dividers (`⋯ N unchanged lines`), or a clean *"No changes"* empty state.
- **`Versions` View**:
  - List of `Published Config` versions (`v14`, optional `restored from vX`, publisher, relative time, short hash) with a clean bottom action row containing `View`, `Diff` (hidden on the oldest version; compares against the immediately preceding entry in `versions`), and `Apply` actions.
  - **Inspect Version Modal**: Displays hash, timestamp, `Firewall` / `Ethers` toggle, copy button, scrollable code block, and `Apply vX` CTA.
  - **Version Diff Modal (`v<prev> → v<curr>`)**: Displays `Firewall` / `Ethers` pill toggle, `+N` / `-N` delta counts, copy button, vertically/horizontally scrollable unified diff with dual line numbers and collapsed unchanged hunks, `Close`, and `Apply v<curr>` CTA when applicable.
  - **Apply Version Confirmation**: Warns that restoring discards unpublished drafts and immediately publishes a new version.

---

### E. Router Telemetry & Sync Logs (`Router` — `ADMIN` only)
- **Router Telemetry Card**:
  - OpenWrt firmware version, WAN status, `Applied vX / Published vY`, relative timestamp, horizontal progress bars (`Uptime`, `CPU %`, `RAM %`, `Disk Free`, `DHCP Leases`), and conditional `Last error` alert. (Fake `Simulate Sync` button removed.)
- **Router Setup Script Card**: Connected Server Instance URL, monospace cron/script snippet, and `Copy` button.
- **Router Sync Logs**: Chronological list with version, status dot (`applied` green, `rolled_back` amber, `failed` red), relative time, and optional error text.

---

### F. Audit Log (`Audit Log` — `ADMIN` only)
- Search input (actions or actors) + horizontal target-type filter chips (`ALL`, `DEVICE`, `GROUP`, `CONFIG`, `ACCOUNT`, `SETTINGS`, `ROUTER`).
- Log cards showing monospace `action`, relative time, and `Actor Name (preserved even if deleted) · TARGET_TYPE`.
- `Load More (loaded/total)` pagination button when more entries exist.

---

### G. Settings (`Settings` — `ADMIN` & `MANAGE`-capable `MANAGER`/`MEMBER`)
- **Access Control Pause (`Allow All Mode`) Card**: Strictly monochrome (`canvas`/`surface`/`hairline`, no extra colors) with plain, jargon-free copy and `12-hour AM/PM` timestamps. Shows active state (`Off`, `Active · Indefinite`, or `Active until <date, h:mm AM/PM>`), **Hours** (`1, 2, 3, 6, 8, 12`), and **Pick a date and time** (calendar starting Today + `12-hour AM/PM` time picker, capped at 7 days for `MANAGER` and 3 days for `MEMBER`) with **Save to Draft** and **Turn Off** actions (respecting max-wins / role-precedence rules and showing an inline cap prompt + max-select option when `MANAGER`/`MEMBER` exceed their limit). `ADMIN` also retains the **Indefinite** switch (with confirmation when turning ON).
- **Accounts Management (`ADMIN` only)**:
  - Header with count + `Invite` CTA.
  - Account cards showing name (`(You)` badge on self), monospace email, `Role · Status · Group count`, and `Edit` / `Delete` actions (no self-delete; Delete shows confirmation).
  - **Invite / Edit Account Sheet**: Google email (locked on edit), Display Name, Role selector (`Admin`, `Manager`, `Member`), `Account Active` toggle (on edit), and a clean **Group Permissions Matrix** (`None` | `View` | `Manage` per group) when role is non-Admin.
- **Base Firewall Template Card (`ADMIN` only)**: Multi-line monospace UCI config editor with `Reset`, copy, and `Save to Draft` actions.
- **System → Reboot Router (`ADMIN` & `MANAGE`-capable `MANAGER`)**: Coral Rose destructive pill button with confirmation dialog, pending `"Reboot queued — waiting for router"` banner, and **Cancel Reboot** action (10-minute TTL).

---

### H. Account & Preferences (`Account` — All Roles)
- **Identity Card**: Initials monogram badge, Display Name, monospace email, Role badge.
- **Access Scope Card**: Full-access summary for `ADMIN`; list of assigned `Group`s with `VIEW` / `MANAGE` badges for `MANAGER` & `MEMBER`.
- **Appearance**: `System` | `Dark` | `Light` selector.
- **Server Instance**: Current URL + `Change` button (confirmation dialog warning it signs out and clears cache).
- **App Update**: Displays current app version, manual **Check for Updates** action, and one-tap **Update** download/SHA-256 verification/install flow from GitHub Releases (per [ADR-0009](adr/0009-github-releases-in-app-updater.md)).
- **Session Management**: `Sign Out` (this device only) and destructive `Sign Out All Devices` (confirmation dialog warning it revokes all browser and mobile sessions).
