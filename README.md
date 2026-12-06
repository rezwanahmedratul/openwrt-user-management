# OpenWrt Access Manager

A minimal monochrome access control panel and router configuration sync system for managing per-device internet access, group schedules, draft-and-publish diffs, and automated `/etc/config/firewall` + `/etc/ethers` updates on OpenWrt routers.

---

## Features

- **Device & Group Access Control**: Manage devices by MAC address and sanitized `/etc/ethers` hostname, organize them into groups, and toggle allow/block states.
- **OpenWrt Local-Time Schedules**: Configure per-group `start_date`, `stop_date`, `start_time`, `stop_time`, and `weekdays` rules (emits `option utc_time '0'` so the router evaluates schedules in local time).
- **Draft, Undo/Redo, History Drawer & Publish Workflow**: Every change edits the draft state backed by an undo/redo stack in PostgreSQL. Inspect pending draft actions in the Draft History drawer, preview unified/split diffs against the active configuration, publish a new immutable version, or restore any snapshotted previous version.
- **Safety-First Config Generator**: Automatically omits disabled groups or groups with zero allowed devices so empty `ACCEPT` rules never open unintended traffic.
- **Invite-Only Google Sign-In & RBAC**:
  - **ADMIN**: Full access to all groups, ungrouped devices, account invites, group permissions (`VIEW` / `MANAGE`), Base Firewall Template, Allow All Mode, audit logs, and router telemetry.
  - **MEMBER**: Scoped strictly to assigned groups with `VIEW` (read-only) or `MANAGE` permissions.
- **Automated Router Sync & Rollback**: OpenWrt polls `/api/config/*` via [`scripts/sync-config.sh`](scripts/sync-config.sh), validates `uci` syntax and SHA-256 checksums, backs up existing configs, reloads `firewall` and `dnsmasq`, and automatically rolls back if WAN connectivity fails. Includes an `ADMIN`-only `POST /api/admin/router/simulate-sync` helper on the Router page for verifying sync logs and heartbeats without a physical router.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Framework** | **TanStack Start** (React 19, TanStack Router, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons) |
| **Backend API** | TanStack Start Web-standard `/api/*` server routes (`src/routes/api/$.ts` → `src/server/api-handler.ts`) powered by Nitro |
| **Database** | PostgreSQL on **Supabase** via `pg` (`src/server/db.ts`), with SQL schema & RLS in [`supabase/migrations/`](supabase/migrations/) |
| **Authentication** | **Firebase Authentication** (Google Sign-In client SDK + server-side RS256 ID token verification via Google public X.509 certificates + HMAC-SHA256 `HttpOnly` session cookies) |
| **Hosting** | **Vercel** (Nitro TanStack Start preset) or any Node.js host |
| **Router Client** | POSIX `ash` shell script ([`scripts/sync-config.sh`](scripts/sync-config.sh)) |

---

## Quick Start (Local Development)

### 1. Prerequisites

- **Node.js** 20+ and **npm**
- A **Supabase** project (free tier works)
- A **Firebase** project with Google Sign-In enabled (see [Deployment Guide](docs/deployment.md) for full setup)

### 2. Install Dependencies

```bash
npm install
```

### 3. Apply the Supabase Database Schema

1. Open your Supabase project → **SQL Editor** → **New query**.
2. Run [`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql) to create all 10 tables, indexes, Row Level Security (RLS) lockdown policies, the default OpenWrt base firewall template, and initial admin seed records.
3. Run [`supabase/migrations/0002_account_deletion_preserve_history.sql`](supabase/migrations/0002_account_deletion_preserve_history.sql) to enable history-preserving account deletion (`actor_label` / `published_by_label` snapshots and `ON DELETE SET NULL` foreign keys).
4. Run [`supabase/migrations/0003_draft_safety_and_config_snapshots.sql`](supabase/migrations/0003_draft_safety_and_config_snapshots.sql) to add draft conflict-guard metadata (`entity_keys`, `target_group_ids`, `undone_by_admin`) and `published_configs` restore snapshots (`snapshot_json`, `restored_from_version`).

### 4. Configure Environment Variables

Copy the template and fill in your values:

```bash
cp .env.example .env
```

See [Environment Variables](#environment-variables) below or the step-by-step instructions in [`docs/deployment.md`](docs/deployment.md).

### 5. Run Locally

```bash
npm run dev
```

The TanStack Start + Vite dev server starts on **http://localhost:3000**.

### Useful Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start TanStack Start development server (`vite dev --port 3000 --host 0.0.0.0`) |
| `npm run build` | Build production TanStack Start + Nitro bundle into `.output/` (`vite build`) |
| `npm start` | Start production Nitro Node server (`node .output/server/index.mjs`) |
| `npm run lint` | Run TypeScript type check (`tsc --noEmit`) |
| `npm test` | Run unit & API test suite (`tsx --test src/lib/__tests__/*.test.ts`) |

---

## Environment Variables

All environment variables are declared in [`.env.example`](.env.example).

| Variable | Scope | Required | Description & Where to Find |
| --- | --- | --- | --- |
| `DATABASE_URL` | Server | **Yes** | Supabase PostgreSQL URI. Use **Transaction Pooler (port `6543`)** on Vercel Serverless or **Session Pooler (port `5432`)** on persistent Node servers. Found in **Supabase → Connect**. |
| `DIRECT_URL` | Server / CLI | Recommended | Supabase Direct or Session Pooler URI (port `5432`) for manual `psql`/migration tasks. Found in **Supabase → Connect**. |
| `SESSION_SECRET` | Server | **Yes (Prod)** | Secret string (min 16 chars) used to sign HMAC-SHA256 `owrt_session` cookies. Generate with `openssl rand -hex 32`. Required on Vercel so sessions persist across serverless instances. |
| `ROUTER_SECRET` | Server + Router | **Yes** | Bearer token protecting `/api/config/*` router sync endpoints. Must match `ROUTER_SECRET` on your OpenWrt router. Generate with `openssl rand -hex 32`. |
| `ADMIN_EMAIL` | Server | Recommended | Google email automatically granted `ADMIN` role and `ACTIVE` status on boot (alongside the pre-seeded bootstrap admins in `0001_initial_schema.sql` and `ensureBootstrapAdmin`). |
| `FIREBASE_PROJECT_ID` | Server | **Yes** | Firebase Project ID used to verify `aud` and `iss` claims on RS256 Firebase ID tokens. Found in **Firebase Console → Project Settings → General**. |
| `ENABLE_DEV_AUTH` | Server | Optional | Local dev only (`NODE_ENV=development` + `ENABLE_DEV_AUTH=true`) to allow the `"Sign in as Admin (Dev)"` shortcut. |
| `VITE_FIREBASE_API_KEY` | Client (Build) | **Yes*** | Firebase Web App `apiKey` (**Firebase Console → Project Settings → General → Your apps**). |
| `VITE_FIREBASE_AUTH_DOMAIN` | Client (Build) | **Yes*** | Firebase Web App `authDomain` (`<project-id>.firebaseapp.com`). |
| `VITE_FIREBASE_PROJECT_ID` | Client (Build) | **Yes*** | Firebase Web App `projectId`. |
| `VITE_FIREBASE_STORAGE_BUCKET` | Client (Build) | **Yes*** | Firebase Web App `storageBucket`. |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Client (Build) | **Yes*** | Firebase Web App `messagingSenderId`. |
| `VITE_FIREBASE_APP_ID` | Client (Build) | **Yes*** | Firebase Web App `appId`. |

> \* `src/lib/firebase.ts` includes fallback values for the default project (`REDACTED_FIREBASE_PROJECT_ID`). For your own deployment, override all six `VITE_FIREBASE_*` keys and `FIREBASE_PROJECT_ID` with your own Firebase project values.

---

## Router Sync API Contract

All router endpoints require `Authorization: Bearer <ROUTER_SECRET>`:

- `GET /api/config/version` — Returns `{ "version": <number>, "hash": "<sha256>" }`.
- `GET /api/config/firewall?download=true` — Returns generated `/etc/config/firewall` as `text/plain`.
- `GET /api/config/ethers?download=true` — Returns generated `/etc/ethers` as `text/plain`.
- `POST /api/config/status` — Records apply/failure/rollback status (`applied`, `failed`, `rolled_back`).
- `POST /api/config/heartbeat` — Records router telemetry (`uptime`, `openwrt_version`, `config_version`, `cpu_usage`, `memory_usage`, `disk_free`, `wan_status`, `client_count`, `last_error`).

---

## Documentation

- **[Detailed Deployment Guide](docs/deployment.md)** — Complete step-by-step instructions for hosting on Vercel, setting up Supabase PostgreSQL, configuring Firebase Google Auth & Supabase Google Auth, finding every `.env` key/secret, and connecting an OpenWrt router.
- **[Design Specification](docs/design-spec.md)** — Product goals, RBAC rules, config generation safety rules, and UI flows.
- **[Domain Glossary](GLOSSARY.md)** — Canonical project terminology.
- **[Architecture Decision Records](docs/adr/)** — Key architectural decisions (including the decided migration target to **TanStack Start** in [`0003-tanstack-start-pg-and-cert-auth.md`](docs/adr/0003-tanstack-start-pg-and-cert-auth.md)).
