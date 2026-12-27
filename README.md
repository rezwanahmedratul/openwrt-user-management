<div align="center">

<img src="public/favicon.svg" alt="OpenWrt Access Manager" width="56" height="56" />

# OpenWrt Access Manager

**Minimal monochrome access control panel and automated router sync system for OpenWrt.**

Manage per-device internet access, local-time **Group** schedules, draft-and-publish diffs with undo/redo, and automated `/etc/config/firewall` + `/etc/ethers` rollouts—without touching LuCI or SSH.

[![TanStack Start](https://img.shields.io/badge/TanStack_Start-React_19-000000?style=flat-square)](https://tanstack.com/start)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-000000?style=flat-square)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-000000?style=flat-square)](https://supabase.com/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-000000?style=flat-square)](https://tailwindcss.com/)
[![Vercel](https://img.shields.io/badge/Deploy-Vercel_%2F_Nitro-000000?style=flat-square)](https://vercel.com/)

[Quick Start](#quick-start) · [Architecture](#architecture) · [Environment Variables](#environment-variables) · [Router Sync API](#router-sync-api-contract) · [Deployment Guide](docs/deployment.md)

</div>

---

## Highlights

- **Per-Device & Group Access Control** — Manage every **DEVICE** by normalized MAC address (`AA:BB:CC:DD:EE:FF`) and sanitized `/etc/ethers` name, organize clients into **Group**s, and toggle internet access with instant optimistic UI updates.
- **OpenWrt Local-Time Schedules** — Configure per-**Group** `start_date`, `stop_date`, `start_time`, `stop_time`, and `weekdays` rules. Automatically emits `option utc_time '0'` so OpenWrt evaluates schedules in local router time.
- **Draft, Undo/Redo, History Drawer & Publish** — Every edit modifies the database draft state and records a reversible **Draft Action** (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`). Inspect pending actions in the Draft History drawer, review unified/split diffs against the active **Published Config**, publish immutable versions, or restore any snapshotted previous version.
- **Safety-First Config Generator** — Disabled **Group**s or **Group**s with zero allowed **DEVICE**s are omitted from `/etc/config/firewall` so empty `ACCEPT` rules never open unintended traffic.
- **Invite-Only Google Sign-In & RBAC** — Unknown Google accounts are rejected (`403`).
  - **ADMIN**: Full control over **Group**s, **Ungrouped** **DEVICE**s, **Account** invites, **Group Permission**s (`VIEW` / `MANAGE`), **Base Firewall Template**, **Allow All Mode** (indefinite or timed), **Audit Log**s, **Router Heartbeat** telemetry, and version rollbacks.
  - **MANAGER**: Scoped to assigned **Group**s (`VIEW` read-only or `MANAGE` with group metadata/schedule edits, draft undo/redo, publish, and timed **Allow All Mode** up to 7 days).
  - **MEMBER**: Scoped to assigned **Group**s (`VIEW` read-only or `MANAGE` with device edits, draft undo/redo, publish, and timed **Allow All Mode** up to 3 days).
- **Native Android Client (`OpenWrt Access`)** — Open-source **Kotlin + Jetpack Compose** app under [`android/`](android/README.md) (`minSdk 30`, `targetSdk 35`, 4 GB+ RAM) with BYO-**Server Instance** system browser + PKCE sign-in, 30-day sliding encrypted sessions, GitHub Releases in-app updater, and split local vs. all-devices sign-out.
- **Automated Router Sync & WAN Rollback** — [`scripts/sync-config.sh`](scripts/sync-config.sh) polls `/api/config/*`, verifies `uci` syntax and combined SHA-256 checksums, backs up existing configs, reloads `firewall` and `dnsmasq`, and automatically rolls back if WAN connectivity fails.

---

## Architecture

```text
┌──────────────────────┐       HTTPS        ┌───────────────────────────────────────────┐
│   Admin / Member     │ ─────────────────► │               Vercel / Bun                │
│   Browser (SPA)      │                    │  ┌─────────────────────────────────────┐  │
└──────────────────────┘                    │  │ TanStack Start Client (.output/)    │  │
           │                                │  │ TanStack Router (defaultSsr: false) │  │
           │ Google OAuth                   │  └─────────────────────────────────────┘  │
           ▼                                │  ┌─────────────────────────────────────┐  │
┌──────────────────────┐                    │  │ Nitro API (src/routes/api/$.ts)     │  │
│    Firebase Auth     │ ── ID Token ─────► │  │ -> src/server/api-handler.ts        │  │
│  (X.509 RS256 Certs) │                    │  └──────────────────┬──────────────────┘  │
└──────────────────────┘                    └─────────────────────┼─────────────────────┘
                                                                  │
┌──────────────────────┐       HTTPS +                            │ pg.Pool (TLS,
│    OpenWrt Router    │    Bearer ROUTER_SECRET                  │ Transaction Mode
│  (sync-config.sh)    │ ─────────────────────────────►           │ Port 6543)
└──────────────────────┘  /api/config/*                           ▼
                                                        ┌───────────────────────────────┐
                                                        │   Supabase PostgreSQL + RLS   │
                                                        └───────────────────────────────┘
```

| Layer | Technology |
| --- | --- |
| **Frontend** | **TanStack Start** (React 19, TanStack Router `defaultSsr: false`, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons) |
| **Backend API** | Web-standard `/api/*` server routes ([`src/routes/api/$.ts`](src/routes/api/$.ts) → [`src/server/api-handler.ts`](src/server/api-handler.ts)) powered by Nitro |
| **Caching** | Client `localStorage` SWR + in-memory TTL cache & idle warmup ([`client-cache.ts`](src/lib/client-cache.ts), [`prefetch.ts`](src/lib/prefetch.ts)), server `DbClient` micro-cache ([`cache.ts`](src/server/cache.ts)), and strong `ETag` (`304 Not Modified`) |
| **Database** | PostgreSQL on **Supabase** via `pg.Pool` ([`src/server/db.ts`](src/server/db.ts)) with raw parameterized SQL & RLS in [`supabase/migrations/`](supabase/migrations/) |
| **Authentication** | **Firebase Auth** (Google Sign-In + server-side RS256 X.509 verification) + HMAC-SHA256 `HttpOnly` cookies + Bearer tokens (including BYO-Server Android PKCE handoff) |
| **Android Client** | Native **Kotlin + Jetpack Compose (Material 3)** ([`android/`](android/README.md)) using OkHttp, Tink AEAD, DataStore, and system browser PKCE sign-in |
| **Router Client** | POSIX `ash` script ([`scripts/sync-config.sh`](scripts/sync-config.sh)) |

---

## Project Structure

```text
├── android/                        # Native Kotlin + Jetpack Compose Android client (OpenWrt Access)
├── docs/
│   ├── adr/                        # Architecture Decision Records (ADR-0003 to ADR-0010)
│   ├── android-stitch-ui-spec.md   # Android Material 3 UI/UX specification
│   ├── deployment.md               # Step-by-step production deployment guide
│   └── design-spec.md              # Product goals, RBAC rules, UI & caching architecture
├── scripts/
│   ├── sync-config.sh              # OpenWrt router polling, validation & rollback script
│   └── vercel-ignore.sh            # Skips Vercel web builds on Android/docs/CI-only commits
├── src/
│   ├── components/                 # AppShell, AccessControlCard, Dialog, Modals, MacSegmentInput, ToggleSwitch
│   ├── lib/                        # API client, app-context, local-draft, allow-all-policy, device-duplicate, client cache, prefetch, RBAC, validators, tests
│   ├── pages/                      # Dashboard, Devices, Config Preview, Router, Logs, Settings, Profile
│   ├── routes/                     # TanStack Router file routes + /api/$ Nitro catch-all
│   └── server/                     # account-store, api-handler, auth, cache, config-store, db, draft-engine, firebase-verify, telemetry-store
├── supabase/migrations/            # 0001 initial schema, 0002 manager/member roles, 0003 timed allow-all mode
├── GLOSSARY.md                     # Canonical domain terminology
├── shell.nix                       # NixOS development shell (Bun, Node, psql, OpenSSL, etc.)
└── vite.config.ts                  # TanStack Start + Nitro + Tailwind v4 configuration
```

---

## Quick Start

### 1. Prerequisites

- **Bun** 1.3+ (or **Nix / NixOS**: run `nix-shell` in the repo root using [`shell.nix`](shell.nix) to load `bun`, `nodejs_22`, `postgresql`, `openssl`, `curl`, `jq`, `gh`, `git`, and `shellcheck`)
- A **Supabase** project (free tier works)
- A **Firebase** project with Google Sign-In enabled (see [Deployment Guide](docs/deployment.md))

### 2. Install Dependencies

```bash
bun install
```

### 3. Apply Supabase Migration

Open your Supabase project → **SQL Editor** → **New query**, and run the idempotent schema & RLS migration:

1. [`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql) — Creates all 10 tables (including history-preserving `actor_label` / `published_by_label` snapshots, `ON DELETE SET NULL` foreign keys, draft conflict-guard metadata, and config restore snapshots), indexes, RLS lockdown policies, default base firewall template, and initial `pub_initial` config.
2. [`supabase/migrations/0002_manager_and_member_roles.sql`](supabase/migrations/0002_manager_and_member_roles.sql) — Migrates `MEMBER` → `MANAGER`, adds the stricter `MEMBER` role, adds `accounts.token_version` for immediate session revocation, and creates the `rate_limits` table.
3. [`supabase/migrations/0003_timed_allow_all_mode.sql`](supabase/migrations/0003_timed_allow_all_mode.sql) — Adds `allow_all_until` and `allow_all_set_by_role` to `router_settings` for role-capped timed **Allow All Mode** and server auto-expiry.

### 4. Configure Environment Variables

```bash
cp .env.example .env
```

Fill in `DATABASE_URL`, `SESSION_SECRET`, `ROUTER_SECRET`, `ADMIN_EMAIL`, and your Firebase keys (see [Environment Variables](#environment-variables) below).

### 5. Start Local Development

```bash
bun run dev
```

The TanStack Start + Vite dev server starts at **http://localhost:3000**.

### Available Scripts

| Command | Description |
| --- | --- |
| `bun run dev` | Start TanStack Start + Vite dev server (`http://localhost:3000`) |
| `bun run build` | Build production client and Nitro server bundle into `.output/` |
| `bun start` | Run production Nitro server (`bun .output/server/index.mjs`) |
| `bun run lint` | Run TypeScript type check (`bunx tsc --noEmit`) |
| `bun test` | Run unit & API test suite (`bun test src/lib/__tests__/*.test.ts`) |

---

## Environment Variables

All variables are declared in [`.env.example`](.env.example).

| Variable | Scope | Required | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | Server | **Yes** | Supabase PostgreSQL URI. Use **Transaction Pooler (`6543`)** on Vercel Serverless or **Session Pooler (`5432`)** on persistent Bun servers. |
| `DIRECT_URL` | Server / CLI | Optional | CLI / `psql` migrations only (not read by the app runtime). Supabase Direct or Session Pooler URI (`5432`). |
| `SESSION_SECRET` | Server | **Yes (Prod)** | Secret (min 16 chars) signing HMAC-SHA256 `owrt_session` cookies (`openssl rand -hex 32`). Required when `NODE_ENV=production` or `VERCEL=1`. |
| `ROUTER_SECRET` | Server + Router | **Yes** | Bearer token protecting `/api/config/*` router sync endpoints (`openssl rand -hex 32`). |
| `ADMIN_EMAIL` | Server | Recommended | Comma-separated Google email(s) automatically provisioned/promoted to `ADMIN` + `ACTIVE` on Google sign-in (and on dev boot). |
| `VITE_FIREBASE_API_KEY` | Client (Build) | **Yes** | Firebase Web App `apiKey`. |
| `VITE_FIREBASE_AUTH_DOMAIN` | Client (Build) | **Yes** | Firebase Web App `authDomain` (`<project-id>.firebaseapp.com`). |
| `VITE_FIREBASE_PROJECT_ID` | Client (Build) | **Yes** | Firebase Web App `projectId`. |
| `VITE_FIREBASE_STORAGE_BUCKET` | Client (Build) | **Yes** | Firebase Web App `storageBucket`. |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Client (Build) | **Yes** | Firebase Web App `messagingSenderId`. |
| `VITE_FIREBASE_APP_ID` | Client (Build) | **Yes** | Firebase Web App `appId`. |
| `FIREBASE_PROJECT_ID` | Server | Optional | Firebase Project ID used to verify `aud` and `iss` claims on RS256 Firebase ID tokens. Falls back to `VITE_FIREBASE_PROJECT_ID` if omitted. |
| `ENABLE_DEV_AUTH` | Server | Optional | Local dev only: set to `true` alongside `NODE_ENV=development` to allow `"Sign in as Admin (Dev)"`. |
| `RUN_DB_BOOT_CHECKS` | Server | Optional | Set to `true` to run DB schema/seed boot checks on production cold starts (defaults to `false` in prod, `true` in dev). |
| `DATABASE_SSL_REJECT_UNAUTHORIZED` | Server | Optional | Defaults to `true` for non-Supabase remote hosts and `false` for Supabase Pooler hosts unless `DATABASE_CA_CERT`, `sslmode=verify-full`/`verify-ca`, or `true` is set. |
| `DATABASE_CA_CERT` | Server | Optional | PEM-encoded CA certificate (supports `\n` escapes) for strict TLS verification against Supabase or custom PostgreSQL CAs. |

---

## Router Sync API Contract

All router endpoints require `Authorization: Bearer <ROUTER_SECRET>` and bypass server metadata caching so newly published configs are visible immediately across all serverless instances:

| Method & Path | Description |
| --- | --- |
| `GET /api/config/version` | Returns `{ "version": <number>, "hash": "<sha256>", "rebootRequest": { "id", "requestedAt", "expiresAt" } | null }` with strong `ETag` |
| `GET /api/config/firewall?download=true` | Returns generated `/etc/config/firewall` (`text/plain`) |
| `GET /api/config/ethers?download=true` | Returns generated `/etc/ethers` (`text/plain`) |
| `POST /api/config/status` | Records **Router Sync Log** status (`applied`, `failed`, or `rolled_back`) |
| `POST /api/config/heartbeat` | Records **Router Heartbeat** telemetry (`uptime`, `openwrt_version`, `config_version`, `cpu_usage`, `memory_usage`, `disk_free`, `wan_status`, `client_count`, `last_error`) |
| `POST /api/config/reboot-ack` | Atomically clears a matching non-expired **Reboot Request** before the router runs `reboot` |

---

## Documentation

- **[Deployment Guide](docs/deployment.md)** — Production setup for Supabase PostgreSQL, Firebase Auth, Vercel (TanStack Start + Nitro), and OpenWrt `sync-config.sh`.
- **[Design Specification](docs/design-spec.md)** — Product goals, RBAC rules, config generation safety invariants, UI flows, and caching architecture.
- **[Domain Glossary](GLOSSARY.md)** — Canonical project vocabulary.
- **[Architecture Decision Records](docs/adr/)** — [Draft-and-Publish Config Model](docs/adr/0002-draft-publish-config-model.md), [TanStack Start, `pg`, and X.509 Auth](docs/adr/0003-tanstack-start-pg-and-cert-auth.md), [Bun Runtime & Toolchain](docs/adr/0004-bun-runtime-and-toolchain.md), [Optimistic Session Boot & Prod DB Checks](docs/adr/0005-optimistic-session-boot-and-prod-db-checks.md), [Three-Role RBAC Model](docs/adr/0006-three-role-rbac-model.md), [Kotlin Android BYO-Server & PKCE Auth](docs/adr/0007-kotlin-android-byo-server-and-pkce-auth.md), and [Piggybacked Router Reboot Request](docs/adr/0011-piggybacked-router-reboot-request.md).
- **[Android App Guide](android/README.md)** — Local `./gradlew` builds, emulator/device testing against `bun run dev`, and GitHub Actions APK/AAB release signing.
