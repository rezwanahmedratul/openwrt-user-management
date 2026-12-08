# Deployment Guide: Vercel, Supabase, Firebase Auth & OpenWrt

This guide covers everything needed to deploy **OpenWrt Access Manager** to production: provisioning **Supabase PostgreSQL**, configuring **Firebase Google Authentication**, generating secrets, deploying **TanStack Start + Nitro** on **Vercel**, and connecting your **OpenWrt router**.

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Step 1 — Set Up Supabase PostgreSQL](#2-step-1--set-up-supabase-postgresql)
3. [Step 2 — Set Up Google Authentication](#3-step-2--set-up-google-authentication)
   - [Firebase Google Sign-In](#firebase-google-sign-in)
4. [Step 3 — Environment Secrets & Key Reference](#4-step-3--environment-secrets--key-reference)
5. [Step 4 — Deploy to Vercel](#5-step-4--deploy-to-vercel)
6. [Step 5 — Configure OpenWrt Router Sync (`sync-config.sh`)](#6-step-5--configure-openwrt-router-sync-sync-configsh)
7. [Verification & Troubleshooting](#7-verification--troubleshooting)

---

## 1. Architecture Overview

```text
┌──────────────────────┐       HTTPS        ┌───────────────────────────────────────────┐
│   Admin / Member     │ ─────────────────► │               Vercel / Bun                │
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

- **Frontend**: Built by TanStack Start + Vite 8 (`bun run build` → `.output/public/`) with client-rendered TanStack Router routes (`defaultSsr: false` in [`src/start.ts`](../src/start.ts)).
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
2. Run the consolidated migration file:
   1. [`supabase/migrations/0001_initial_schema.sql`](../supabase/migrations/0001_initial_schema.sql) — Creates all 10 tables (`accounts`, `groups`, `group_permissions`, `devices`, `router_settings`, `draft_actions`, `published_configs`, `router_sync_logs`, `router_heartbeats`, `audit_logs`, including `actor_label` / `published_by_label` snapshots, `ON DELETE SET NULL` foreign keys, draft conflict-guard metadata, and config restore snapshots), indexes, RLS lockdown (`deny_public_api_*` + `REVOKE ALL ... FROM anon, authenticated`), default base firewall template, and initial `published_configs` v1.
3. Confirm the script completes without errors. It is idempotent (and `src/server/db.ts` also includes boot-time fallback guards in local dev or when `RUN_DB_BOOT_CHECKS=true`).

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

### Firebase Google Sign-In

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
   - Set `ADMIN_EMAIL` to your primary Google address; `ensureBootstrapAdminForLogin` in `POST /api/auth/session` automatically provisions/promotes it to `ADMIN` + `ACTIVE` when you sign in (with zero cold-start overhead). Invite additional accounts from **Settings → Accounts & Permissions** in the web UI.

---

## 4. Step 3 — Environment Secrets & Key Reference

Generate two distinct 64-character hex secrets for `SESSION_SECRET` and `ROUTER_SECRET`:

```bash
openssl rand -hex 32
```

| Variable | Visibility | Required | Where to Find / How to Set |
| --- | --- | --- | --- |
| `DATABASE_URL` | Server Secret | **Yes** | Supabase Dashboard → **Connect → URI → Transaction pooler (`6543`)**. |
| `DIRECT_URL` | Server / CLI | Optional | CLI / `psql` migrations only (not read by the app runtime). Supabase **Direct / Session pooler (`5432`)**. |
| `SESSION_SECRET` | Server Secret | **Yes (Prod)** | `openssl rand -hex 32` (≥ 16 chars). Required when `NODE_ENV=production` or `VERCEL=1`. |
| `ROUTER_SECRET` | Server Secret | **Yes** | `openssl rand -hex 32`. Must match `ROUTER_SECRET` on your OpenWrt router. |
| `ADMIN_EMAIL` | Server Config | Recommended | Comma-separated Google/Gmail address(es), auto-provisioned/promoted to `ADMIN` on Google sign-in (and on dev boot). |
| `VITE_FIREBASE_API_KEY` | Client (Build) | **Yes** | Firebase Web App `apiKey`. |
| `VITE_FIREBASE_AUTH_DOMAIN` | Client (Build) | **Yes** | Firebase Web App `authDomain`. |
| `VITE_FIREBASE_PROJECT_ID` | Client (Build) | **Yes** | Firebase Web App `projectId`. |
| `VITE_FIREBASE_STORAGE_BUCKET` | Client (Build) | **Yes** | Firebase Web App `storageBucket`. |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Client (Build) | **Yes** | Firebase Web App `messagingSenderId`. |
| `VITE_FIREBASE_APP_ID` | Client (Build) | **Yes** | Firebase Web App `appId`. |
| `FIREBASE_PROJECT_ID` | Server Config | Optional | Firebase Project ID for server-side RS256 token verification. Falls back to `VITE_FIREBASE_PROJECT_ID` if omitted. |
| `ENABLE_DEV_AUTH` | Server (Local) | Optional | Local dev only: set `true` with `NODE_ENV=development` to allow `"Sign in as Admin (Dev)"`. Never set in production. |
| `RUN_DB_BOOT_CHECKS` | Server Config | Optional | Set `true` to run DB schema/seed boot checks on production cold starts (defaults to `false` in prod, `true` in dev). |
| `DATABASE_SSL_REJECT_UNAUTHORIZED` | Server Config | Optional | Set `true` to enforce strict TLS certificate verification for remote PostgreSQL connections. |

> [!WARNING]
> **Vite Build-Time Variable Rule:**
> Variables prefixed with `VITE_` are compiled into static JavaScript during `bun run build`. Never put `DATABASE_URL`, `SESSION_SECRET`, or `ROUTER_SECRET` in a `VITE_*` variable, and always trigger a fresh Redeploy after changing any `VITE_*` variable.

---

## 5. Step 4 — Deploy to Vercel

This project builds as **TanStack Start + Nitro** ([`vite.config.ts`](../vite.config.ts), [`vercel.json`](../vercel.json)):

- `/api/*` requests are served by Nitro via [`src/routes/api/$.ts`](../src/routes/api/$.ts) → [`src/server/api-handler.ts`](../src/server/api-handler.ts).
- Client assets and server entrypoints are built into `.output/` (`bun run build`).

### 5.1 Import Repository in Vercel

1. Push your repository to **GitHub**, **GitLab**, or **Bitbucket**.
2. In [vercel.com](https://vercel.com), click **Add New... → Project** and import your repo.
3. Verify project settings (Nitro's Vercel preset configures `.output/` automatically, and [`vercel.json`](../vercel.json) runs [`scripts/vercel-ignore.sh`](../scripts/vercel-ignore.sh) so Android/docs/CI-only commits skip Vercel builds):
   - **Framework Preset**: `Nitro` / `Other` (auto-detected)
   - **Root Directory**: `./`
   - **Build Command**: `bun run build`
   - **Install Command**: `bun install`

### 5.2 Configure Environment Variables

Add every variable from [Step 3](#4-step-3--environment-secrets--key-reference) under **Project → Settings → Environment Variables** (or via Vercel CLI):

```bash
bun add -g vercel
vercel login && vercel link

vercel env add DATABASE_URL production
vercel env add SESSION_SECRET production
vercel env add ROUTER_SECRET production
vercel env add ADMIN_EMAIL production
vercel env add VITE_FIREBASE_API_KEY production
vercel env add VITE_FIREBASE_AUTH_DOMAIN production
vercel env add VITE_FIREBASE_PROJECT_ID production
vercel env add VITE_FIREBASE_STORAGE_BUCKET production
vercel env add VITE_FIREBASE_MESSAGING_SENDER_ID production
vercel env add VITE_FIREBASE_APP_ID production
vercel env add FIREBASE_PROJECT_ID production
```

### 5.3 Deploy & Verify Health Endpoint

1. Click **Deploy** (or run `vercel --prod`).
2. Add your production domain (`your-project.vercel.app`) to **Firebase Console → Authentication → Settings → Authorized domains**.
3. Open `https://your-project.vercel.app/api/auth/config` and confirm:
   ```json
   {
     "app": "openwrt-access-manager",
     "apiVersion": 1,
     "capabilities": {
       "mobilePkceAuth": true,
       "slidingRefresh": true,
       "splitLogout": true
     },
     "firebaseConfigured": true,
     "projectId": "your-firebase-project-id",
     "databaseConfigured": true
   }
   ```
4. Visit `https://your-project.vercel.app` and sign in with your `ADMIN_EMAIL` Google account.
5. *(Optional)* Connect the **OpenWrt Access** Android client (see [`android/README.md`](../android/README.md)) directly to `https://your-project.vercel.app` — no separate Firebase Android SDK setup or APK rebuild is required. Android release builds on `android-v*` tags use the GitHub Actions secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) documented in [`android/README.md`](../android/README.md).

> [!TIP]
> If you update any `VITE_FIREBASE_*` variable after the first deploy, redeploy in Vercel with **Use existing Build Cache** unchecked so Vite rebuilds the client bundle.

---

## 6. Step 5 — Configure OpenWrt Router Sync (`sync-config.sh`)

### 6.1 Verify Built-in Tools (Install Packages Only If Missing)

SSH into your router (`ssh root@192.168.1.1`) and check whether HTTPS fetch, CA certificates, and SHA-256 support are already included in your base firmware:

```sh
command -v sha256sum openssl
command -v curl wget uclient-fetch
ls -l /etc/ssl/certs/ca-certificates.crt
```

- **Zero extra packages needed on most modern images:** Recent OpenWrt (`apk`-based) and ImmortalWrt builds typically include `uclient-fetch` (symlinked as `/usr/bin/wget`, with `libustream-openssl` / `libustream-mbedtls`), `ca-bundle` (`/etc/ssl/certs/ca-certificates.crt`), and BusyBox `sha256sum` out of the box. `sync-config.sh` automatically falls back to `wget` (`uclient-fetch`) when `curl` is absent, so **you do not need to install `curl` or `coreutils-sha256sum`**.
- **Minimal / stripped-down images only:** If any capability is missing on your router, install only the missing piece(s) using your firmware's package manager (or set `ROUTER_CA_CERT` in `/root/openwrt-sync-env.sh` to a single small PEM file instead of `ca-bundle`):

```sh
# OpenWrt 24.10+ / 25.x / ImmortalWrt (apk) — install only what is missing:
apk update
apk add ca-bundle                # only if /etc/ssl/certs/ca-certificates.crt is missing
apk add coreutils-sha256sum      # only if neither sha256sum nor openssl exists
apk add curl                     # optional; only if built-in wget/uclient-fetch lacks HTTPS/TLS

# Legacy OpenWrt (opkg) — install only what is missing:
opkg update
opkg install ca-bundle coreutils-sha256sum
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
2. Compares the remote SHA-256 hash against `/var/run/access-manager/last_config_hash`; if unchanged, sends a heartbeat and exits `0`.
3. Downloads `/api/config/firewall?version=<n>&download=true` and `/api/config/ethers?version=<n>&download=true` over verified HTTPS (`curl` or built-in `wget`/`uclient-fetch` with `/etc/ssl/certs/ca-certificates.crt` or `ROUTER_CA_CERT`).
4. Validates `uci show` syntax, rejects HTML error pages, and verifies the combined SHA-256 checksum.
5. Backs up `/etc/config/firewall.bak` and `/etc/ethers.bak`, atomically stages and moves the new files (`mv -f`), and reloads `firewall` and `dnsmasq`.
6. Pings `1.1.1.1` / `8.8.8.8`; **if WAN connectivity fails, it automatically rolls back to `.bak`, reloads services, and reports `rolled_back`.**
7. Records `applied` status + telemetry heartbeat.

> [!NOTE]
> For lab routers without WAN access, you can temporarily set `SKIP_CONNECTIVITY_TEST=1` in `/root/openwrt-sync-env.sh`. Never leave it enabled in production. Also configure **Vercel Firewall / WAF** rate-limiting rules on `/api/auth/session` and `/api/config/*` for edge-level flood protection in addition to the built-in Postgres rate limiter.
>
> **Database migrations**: Run `supabase/migrations/0001_initial_schema.sql` for fresh installs, followed by `supabase/migrations/0002_manager_and_member_roles.sql` to enable the `ADMIN` / `MANAGER` / `MEMBER` roles, `token_version` revocation, and `rate_limits` table. `ADMIN_EMAIL` acts as a break-glass bootstrap owner list — remove an email from `ADMIN_EMAIL` and redeploy before permanently disabling that account.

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
| `403 Access denied for <email>` | Invite-only allowlist blocked an uninvited Google account. | Add the email to `ADMIN_EMAIL` (and redeploy), or invite the account from **Settings → Accounts**. |
| `SESSION_SECRET must be configured...` | `SESSION_SECRET` is unset or `< 16` chars in production (`NODE_ENV=production` / `VERCEL=1`). | Set `SESSION_SECRET` (`openssl rand -hex 32`) in Vercel Environment Variables and redeploy. |
| `/api/auth/config` shows `"databaseConfigured": false` | Missing `DATABASE_URL`, wrong password, or un-encoded special characters. | Check server logs (matching the `Reference:` ID if shown on `503`), verify Transaction Pooler URI (`port 6543`), URL-encode special password characters, and redeploy. |
| `"schema tables are missing"` | Migration hasn't been executed on Supabase yet. | Run `supabase/migrations/0001_initial_schema.sql` in **Supabase SQL Editor**. |
| `MaxClientsInSessionMode` / pool exhaustion | Using Session Pooler (`5432`) or Direct DB under serverless concurrency. | Switch `DATABASE_URL` to Supabase **Transaction Pooler (`6543`)**. |
| Updated `VITE_FIREBASE_*` not taking effect | `VITE_*` variables are inlined at build time. | Trigger a Vercel **Redeploy** with build cache disabled. |
| Router gets `401` / `403` / `503` on `/api/config/*` | `ROUTER_SECRET` missing or mismatched between Vercel and router. | Ensure `ROUTER_SECRET` in Vercel matches `/root/openwrt-sync-env.sh` character-for-character. |
| Router reports `SHA256 checksum mismatch` | Missing `sha256sum`/`openssl` or truncated download. | Verify `sha256sum` (BusyBox) or `openssl` exists; on stripped images lacking them, install `coreutils-sha256sum` (or `openssl-util`) and `ca-bundle` (or `curl` if `uclient-fetch` lacks TLS) via `apk add` or `opkg install`. |
