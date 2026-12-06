# Deployment Guide: Vercel, Supabase, Firebase Auth & OpenWrt

This guide covers everything needed to deploy **OpenWrt Access Manager** to production: provisioning **Supabase PostgreSQL**, configuring **Firebase Google Authentication**, generating secrets, deploying **TanStack Start + Nitro** on **Vercel**, and connecting your **OpenWrt router**.

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Step 1 — Set Up Supabase PostgreSQL](#2-step-1--set-up-supabase-postgresql)
3. [Step 2 — Set Up Google Authentication](#3-step-2--set-up-google-authentication)
   - [Part A: Active App Auth (Firebase Google Sign-In)](#part-a-active-app-auth-firebase-google-sign-in)
   - [Part B: Supabase Google OAuth (Optional Reference)](#part-b-supabase-google-oauth-optional-reference)
4. [Step 3 — Environment Secrets & Key Reference](#4-step-3--environment-secrets--key-reference)
5. [Step 4 — Deploy to Vercel](#5-step-4--deploy-to-vercel)
6. [Step 5 — Configure OpenWrt Router Sync (`sync-config.sh`)](#6-step-5--configure-openwrt-router-sync-sync-configsh)
7. [Verification & Troubleshooting](#7-verification--troubleshooting)

---

## 1. Architecture Overview

```text
┌──────────────────────┐       HTTPS        ┌───────────────────────────────────────────┐
│   Admin / Member     │ ─────────────────► │              Vercel / Node.js               │
│   Browser (SPA)      │                    │  ┌─────────────────────────────────────┐  │
└──────────────────────┘                    │  │ TanStack Start Client (.output/)    │  │
           │                                │  │ TanStack Router (defaultSsr: false) │  │
           │ Google Sign-In                 │  └─────────────────────────────────────┘  │
           ▼                                │  ┌─────────────────────────────────────┐  │
┌──────────────────────┐                    │  │ Nitro API (src/routes/api/$.ts)     │  │
│    Firebase Auth     │ ── ID Token ─────► │  │ -> src/server/api-handler.ts        │  │
│  (Google OAuth)      │    Verified via    │  └──────────────────┬──────────────────┘  │
└──────────────────────┘    Google Certs    └─────────────────────┼─────────────────────┘
                                                                  │
┌──────────────────────┐       HTTPS +                            │ pg.Pool (SSL,
│    OpenWrt Router    │    Bearer ROUTER_SECRET                  │ idleTimeout: 5s,
│  (sync-config.sh)    │ ─────────────────────────────►           │ Transaction Mode
└──────────────────────┘  /api/config/*                           │ Port 6543)
                                                                  ▼
                                                        ┌───────────────────────────────┐
                                                        │   Supabase PostgreSQL         │
                                                        │   (Supavisor Pooler + RLS)    │
                                                        └───────────────────────────────┘
```

- **Frontend**: Built by TanStack Start + Vite 8 (`npm run build` → `.output/public/`) with client-rendered TanStack Router routes (`defaultSsr: false` in [`src/start.ts`](../src/start.ts)).
- **Backend API**: Unified Web-standard `/api/*` server route ([`src/routes/api/$.ts`](../src/routes/api/$.ts) → [`src/server/api-handler.ts`](../src/server/api-handler.ts)) running on Nitro.
- **Database**: [`src/server/db.ts`](../src/server/db.ts) connects to Supabase PostgreSQL via `pg.Pool` with module-level singleton reuse, serverless idle timeouts (`5s`), `@vercel/functions` `attachDatabasePool`, and automatic TLS for remote hosts.
- **Authentication**: Users sign in on the client using Firebase Google OAuth ([`src/lib/firebase.ts`](../src/lib/firebase.ts)). The server verifies RS256 Firebase ID tokens cryptographically against Google's public X.509 certificates ([`src/server/firebase-verify.ts`](../src/server/firebase-verify.ts)), checks the invite-only `accounts` table, and issues an `HttpOnly`, `Secure`, `SameSite=None`, `Partitioned` HMAC-SHA256 `owrt_session` cookie signed with `SESSION_SECRET` ([`src/server/auth.ts`](../src/server/auth.ts)).

---

## 2. Step 1 — Set Up Supabase PostgreSQL

### 2.1 Create a Supabase Project

1. Sign in at [supabase.com/dashboard](https://supabase.com/dashboard) and click **New Project**.
2. Choose an **Organization**, enter a **Name** (e.g. `openwrt-access-manager`), and generate a strong **Database Password** (save it immediately for `DATABASE_URL` and `DIRECT_URL`).
3. Pick a **Region** close to your Vercel deployment region (default Vercel Serverless region is `iad1` / US East unless configured otherwise).
4. Click **Create new project** and wait for provisioning to finish.

### 2.2 Apply Database Migrations & RLS Policies

1. In your Supabase project, open **SQL Editor** → **+ New query**.
2. Run each migration file in order:
   1. [`supabase/migrations/0001_initial_schema.sql`](../supabase/migrations/0001_initial_schema.sql) — Creates all 10 tables (`accounts`, `groups`, `group_permissions`, `devices`, `router_settings`, `draft_actions`, `published_configs`, `router_sync_logs`, `router_heartbeats`, `audit_logs`), indexes, RLS lockdown (`deny_public_api_*` + `REVOKE ALL ... FROM anon, authenticated`), default base firewall template, initial `published_configs` v1, and bootstrap admin seed rows.
   2. [`supabase/migrations/0002_account_deletion_preserve_history.sql`](../supabase/migrations/0002_account_deletion_preserve_history.sql) — Adds `actor_label` / `published_by_label` snapshots and `ON DELETE SET NULL` foreign keys for history-preserving account deletion.
   3. [`supabase/migrations/0003_draft_safety_and_config_snapshots.sql`](../supabase/migrations/0003_draft_safety_and_config_snapshots.sql) — Adds `entity_keys`, `target_group_ids`, `undone_by_admin` on `draft_actions`, plus `snapshot_json` and `restored_from_version` on `published_configs`.
3. Confirm each script completes without errors. All three scripts are idempotent (and `src/server/db.ts` also includes boot-time fallback guards for `0002` and `0003` columns).

### 2.3 Get Connection Strings (`DATABASE_URL` & `DIRECT_URL`)

> [!IMPORTANT]
> **Serverless Connection Rule:**
> Always use Supabase's **Transaction Pooler (port `6543`)** for `DATABASE_URL` on Vercel Serverless. `src/server/db.ts` uses unnamed parameterized queries (`$1, $2, ...`) via `pg`, which is 100% compatible with Supavisor Transaction Mode.

1. In the Supabase Dashboard header, click **Connect** (or **Project Settings → Database → Connection string**) and switch **Type** to **URI**.
2. Copy **two** URIs and replace `[YOUR-PASSWORD]` with your DB password:
   - **`DATABASE_URL` (Vercel Runtime — Transaction Pooler, port `6543`)**:
     ```text
     postgresql://postgres.<PROJECT_REF>:<YOUR_DB_PASSWORD>@aws-0-<REGION>.pooler.supabase.com:6543/postgres
     ```
   - **`DIRECT_URL` (Migrations / CLI — Direct or Session Pooler, port `5432`)**:
     ```text
     postgresql://postgres.<PROJECT_REF>:<YOUR_DB_PASSWORD>@aws-0-<REGION>.pooler.supabase.com:5432/postgres
     ```

> [!WARNING]
> **URL-encode special characters in your DB password!**
> Characters such as `@`, `#`, `$`, `%`, `&`, `/`, `:`, `?`, or `+` must be URL-encoded (e.g. `@` → `%40`, `#` → `%23`, `$` → `%24`, `%` → `%25`) or connection URI parsing will fail.

---

## 3. Step 2 — Set Up Google Authentication

### Part A: Active App Auth (Firebase Google Sign-In)

The app authenticates users via **Firebase Authentication (Google OAuth)** on the client and verifies Firebase ID tokens against Google's public X.509 certificates (`https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com`)—no Firebase Admin service account private key is needed.

1. **Create or select a Firebase project** at [console.firebase.google.com](https://console.firebase.google.com).
2. **Enable Google Sign-In**:
   - Go to **Build → Authentication → Get started → Sign-in method**.
   - Click **Google**, toggle **Enable** ON, select a **Project support email**, and click **Save**.
3. **Register a Web App & copy config keys**:
   - Go to **Project settings** (gear icon) → **Your apps** → click **`</>` (Web)**.
   - Register the app (skip Firebase Hosting if deploying to Vercel) and map the generated `firebaseConfig` values:
     - `apiKey` → `VITE_FIREBASE_API_KEY`
     - `authDomain` → `VITE_FIREBASE_AUTH_DOMAIN`
     - `projectId` → `VITE_FIREBASE_PROJECT_ID` **and** `FIREBASE_PROJECT_ID`
     - `storageBucket` → `VITE_FIREBASE_STORAGE_BUCKET`
     - `messagingSenderId` → `VITE_FIREBASE_MESSAGING_SENDER_ID`
     - `appId` → `VITE_FIREBASE_APP_ID`
4. **Authorize your Vercel domain in Firebase (CRITICAL)**:
   - Go to **Firebase Console → Authentication → Settings → Authorized domains → Add domain**.
   - Add `your-project.vercel.app` and any custom domain (`panel.yourdomain.com`). Without this, login fails with `Firebase: Error (auth/unauthorized-domain)`.
5. **Invite-Only Access & Bootstrap Admin**:
   - Unknown Google accounts return `403 Access denied`.
   - Set `ADMIN_EMAIL` to your primary Google address; `ensureBootstrapAdmin` in `src/server/db.ts` automatically grants it `ADMIN` + `ACTIVE` on startup. Invite additional accounts from **Settings → Accounts & Permissions** in the web UI.

### Part B: Supabase Google OAuth (Optional Reference)

> [!NOTE]
> The current codebase uses **Firebase Auth** (Part A) for sign-in and **Supabase** strictly for PostgreSQL. Only follow this section if you later decide to migrate authentication into Supabase Auth.

1. In [console.cloud.google.com](https://console.cloud.google.com), configure **APIs & Services → OAuth consent screen** (add `supabase.co` and your Vercel domain under Authorized domains, and scopes `email`, `profile`, `openid`).
2. Create an **OAuth client ID** (`Web application`) with:
   - **Authorized JavaScript origins**: `http://localhost:3000`, `https://your-project.vercel.app`, `https://<YOUR_SUPABASE_PROJECT_REF>.supabase.co`
   - **Authorized redirect URIs**: `https://<YOUR_SUPABASE_PROJECT_REF>.supabase.co/auth/v1/callback`
3. In **Supabase Dashboard → Authentication → Providers → Google**, enable Google and paste the Client ID & Secret.
4. In **Supabase Dashboard → Authentication → URL Configuration**, set **Site URL** to `https://your-project.vercel.app` and add `http://localhost:3000/**` and `https://your-project.vercel.app/**` to **Redirect URLs**.

---

## 4. Step 3 — Environment Secrets & Key Reference

Generate two distinct 64-character hex secrets for `SESSION_SECRET` and `ROUTER_SECRET`:

```bash
openssl rand -hex 32
```

| Variable | Visibility | Required | Where to Find / How to Set |
| --- | --- | --- | --- |
| `DATABASE_URL` | Server Secret | **Yes** | Supabase Dashboard → **Connect → URI → Transaction pooler (`6543`)**. |
| `DIRECT_URL` | Server Secret | Recommended | Supabase Dashboard → **Connect → URI → Direct / Session pooler (`5432`)**. |
| `SESSION_SECRET` | Server Secret | **Yes (Prod)** | `openssl rand -hex 32` (≥ 16 chars). Required when `NODE_ENV=production` or `VERCEL=1`. |
| `ROUTER_SECRET` | Server Secret | **Yes** | `openssl rand -hex 32`. Must match `ROUTER_SECRET` on your OpenWrt router. |
| `ADMIN_EMAIL` | Server Config | Recommended | Your Google/Gmail address, seeded as `ADMIN` on startup. |
| `FIREBASE_PROJECT_ID` | Server Config | **Yes** | Firebase Console → **Project Settings → General → Project ID**. |
| `VITE_FIREBASE_API_KEY` | Client (Build) | **Yes** | Firebase Web App `apiKey`. |
| `VITE_FIREBASE_AUTH_DOMAIN` | Client (Build) | **Yes** | Firebase Web App `authDomain`. |
| `VITE_FIREBASE_PROJECT_ID` | Client (Build) | **Yes** | Firebase Web App `projectId`. |
| `VITE_FIREBASE_STORAGE_BUCKET` | Client (Build) | **Yes** | Firebase Web App `storageBucket`. |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Client (Build) | **Yes** | Firebase Web App `messagingSenderId`. |
| `VITE_FIREBASE_APP_ID` | Client (Build) | **Yes** | Firebase Web App `appId`. |
| `ENABLE_DEV_AUTH` | Server (Local) | Optional | Local dev only: set `true` with `NODE_ENV=development` to allow `"Sign in as Admin (Dev)"`. Never set in production. |

> [!WARNING]
> **Vite Build-Time Variable Rule:**
> Variables prefixed with `VITE_` are compiled into static JavaScript during `npm run build`. Never put `DATABASE_URL`, `SESSION_SECRET`, or `ROUTER_SECRET` in a `VITE_*` variable, and always trigger a fresh Redeploy after changing any `VITE_*` variable.

---

## 5. Step 4 — Deploy to Vercel

This project builds as **TanStack Start + Nitro** ([`vite.config.ts`](../vite.config.ts), [`vercel.json`](../vercel.json)):

- `/api/*` requests are served by Nitro via [`src/routes/api/$.ts`](../src/routes/api/$.ts) → [`src/server/api-handler.ts`](../src/server/api-handler.ts).
- Client assets and server entrypoints are built into `.output/` (`npm run build`).

### 5.1 Import Repository in Vercel

1. Push your repository to **GitHub**, **GitLab**, or **Bitbucket**.
2. In [vercel.com](https://vercel.com), click **Add New... → Project** and import your repo.
3. Verify project settings (Nitro's Vercel preset configures `.output/` automatically):
   - **Framework Preset**: `Nitro` / `Other` (auto-detected)
   - **Root Directory**: `./`
   - **Build Command**: `npm run build`
   - **Install Command**: `npm install` (or `bun install`)

### 5.2 Configure Environment Variables

Add every variable from [Step 3](#4-step-3--environment-secrets--key-reference) under **Project → Settings → Environment Variables** (or via Vercel CLI):

```bash
npm i -g vercel
vercel login && vercel link

vercel env add DATABASE_URL production
vercel env add DIRECT_URL production
vercel env add SESSION_SECRET production
vercel env add ROUTER_SECRET production
vercel env add ADMIN_EMAIL production
vercel env add FIREBASE_PROJECT_ID production
vercel env add VITE_FIREBASE_API_KEY production
vercel env add VITE_FIREBASE_AUTH_DOMAIN production
vercel env add VITE_FIREBASE_PROJECT_ID production
vercel env add VITE_FIREBASE_STORAGE_BUCKET production
vercel env add VITE_FIREBASE_MESSAGING_SENDER_ID production
vercel env add VITE_FIREBASE_APP_ID production
```

### 5.3 Deploy & Verify Health Endpoint

1. Click **Deploy** (or run `vercel --prod`).
2. Add your production domain (`your-project.vercel.app`) to **Firebase Console → Authentication → Settings → Authorized domains**.
3. Open `https://your-project.vercel.app/api/auth/config` and confirm:
   ```json
   {
     "firebaseConfigured": true,
     "projectId": "your-firebase-project-id",
     "databaseConfigured": true,
     "databaseError": null
   }
   ```
4. Visit `https://your-project.vercel.app` and sign in with your `ADMIN_EMAIL` Google account.

> [!TIP]
> If you update any `VITE_FIREBASE_*` variable after the first deploy, redeploy in Vercel with **Use existing Build Cache** unchecked so Vite rebuilds the client bundle.

---

## 6. Step 5 — Configure OpenWrt Router Sync (`sync-config.sh`)

### 6.1 Install Required Packages on OpenWrt

SSH into your router (`ssh root@192.168.1.1`) and install HTTPS + SHA-256 tools:

```sh
opkg update
opkg install curl ca-bundle coreutils-sha256sum
```

### 6.2 Copy `scripts/sync-config.sh` to the Router

```bash
scp scripts/sync-config.sh root@192.168.1.1:/root/sync-config.sh
ssh root@192.168.1.1 "chmod +x /root/sync-config.sh"
```

### 6.3 Create a Protected Env Wrapper

Store `ACCESS_MANAGER_URL` and `ROUTER_SECRET` in one `chmod 700` wrapper script:

```sh
cat << 'EOF' > /root/openwrt-sync-env.sh
#!/bin/ash
export ACCESS_MANAGER_URL="https://your-project.vercel.app"
export ROUTER_SECRET="PASTE_YOUR_EXACT_ROUTER_SECRET_HERE"
exec /root/sync-config.sh "$@"
EOF
chmod 700 /root/openwrt-sync-env.sh
```

### 6.4 Test Sync & Heartbeat

```sh
# Full check, validate, apply, connectivity test, and heartbeat
/root/openwrt-sync-env.sh

# Telemetry heartbeat only
/root/openwrt-sync-env.sh heartbeat
```

What `sync-config.sh` performs automatically:
1. Polls `GET /api/config/version` with `Authorization: Bearer $ROUTER_SECRET`.
2. Compares the remote SHA-256 hash against `/tmp/access-manager/last_config_hash`; if unchanged, sends a heartbeat and exits `0`.
3. Downloads `/api/config/firewall?download=true` and `/api/config/ethers?download=true`.
4. Validates `uci show` syntax, rejects HTML error pages, and verifies the combined SHA-256 checksum.
5. Backs up `/etc/config/firewall.bak` and `/etc/ethers.bak`, applies the new files, and reloads `firewall` and `dnsmasq`.
6. Pings `1.1.1.1` / `8.8.8.8`; **if WAN connectivity fails, it automatically rolls back to `.bak`, reloads services, and reports `rolled_back`.**
7. Records `applied` status + telemetry heartbeat.

> [!NOTE]
> For lab routers without WAN access, you can temporarily set `SKIP_CONNECTIVITY_TEST=1` in `/root/openwrt-sync-env.sh`. Never leave it enabled in production.

### 6.5 Schedule via Cron

1. Run `crontab -e` (or **LuCI → System → Scheduled Tasks**) and add:
   ```cron
   */5 * * * * /root/openwrt-sync-env.sh >> /tmp/sync-config.log 2>&1
   ```
2. Enable cron:
   ```sh
   /etc/init.d/cron enable
   /etc/init.d/cron restart
   ```

---

## 7. Verification & Troubleshooting

| Symptom / Error | Cause | Fix |
| --- | --- | --- |
| `Firebase: Error (auth/unauthorized-domain)` | Deployment hostname is not authorized in Firebase. | Add `your-app.vercel.app` (and any custom domain) to **Firebase Console → Authentication → Settings → Authorized domains**. |
| `403 Access denied for <email>` | Invite-only allowlist blocked an uninvited Google account. | Set `ADMIN_EMAIL` in env vars (and reboot/redeploy) or invite the account from **Settings → Accounts**. |
| `SESSION_SECRET must be configured...` | `SESSION_SECRET` is unset or `< 16` chars in production (`NODE_ENV=production` / `VERCEL=1`). | Set `SESSION_SECRET` (`openssl rand -hex 32`) in Vercel Environment Variables and redeploy. |
| `/api/auth/config` shows `"databaseConfigured": false` | Missing `DATABASE_URL`, wrong password, or un-encoded special characters. | Verify Transaction Pooler URI (`port 6543`), URL-encode special password characters, and redeploy. |
| `"schema tables are missing"` | Migrations haven't been executed on Supabase yet. | Run `0001_initial_schema.sql`, `0002_account_deletion_preserve_history.sql`, and `0003_draft_safety_and_config_snapshots.sql` in **Supabase SQL Editor**. |
| `MaxClientsInSessionMode` / pool exhaustion | Using Session Pooler (`5432`) or Direct DB under serverless concurrency. | Switch `DATABASE_URL` to Supabase **Transaction Pooler (`6543`)**. |
| Updated `VITE_FIREBASE_*` not taking effect | `VITE_*` variables are inlined at build time. | Trigger a Vercel **Redeploy** with build cache disabled. |
| Router gets `401` / `403` / `503` on `/api/config/*` | `ROUTER_SECRET` missing or mismatched between Vercel and router. | Ensure `ROUTER_SECRET` in Vercel matches `/root/openwrt-sync-env.sh` character-for-character. |
| Router reports `SHA256 checksum mismatch` | Missing `sha256sum`/`openssl` or truncated download. | Install `coreutils-sha256sum` (or `openssl-util`) and `curl` + `ca-bundle` on OpenWrt. |
