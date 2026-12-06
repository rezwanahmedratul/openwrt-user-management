# Deployment Guide: Vercel, Supabase, Google Auth & OpenWrt

This guide walks through every step required to deploy **OpenWrt Access Manager** to production—from provisioning **Supabase PostgreSQL**, configuring **Google Authentication**, locating and generating every **environment secret**, hosting on **Vercel**, and connecting your **OpenWrt router**.

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Step 1 — Set Up Supabase PostgreSQL](#2-step-1--set-up-supabase-postgresql)
3. [Step 2 — Set Up Google Authentication](#3-step-2--set-up-google-authentication)
   - [Part A: Active App Auth (Firebase Google Sign-In)](#part-a-active-app-auth-firebase-google-sign-in)
   - [Part B: Setting Up Google Auth with Supabase (Reference Guide)](#part-b-setting-up-google-auth-with-supabase-reference-guide)
4. [Step 3 — Complete Environment Secrets & Where to Find Every Key](#4-step-3--complete-environment-secrets--where-to-find-every-key)
5. [Step 4 — Deploy & Configure Secrets on Vercel](#5-step-4--deploy--configure-secrets-on-vercel)
6. [Step 5 — Configure OpenWrt Router Sync (`sync-config.sh`)](#6-step-5--configure-openwrt-router-sync-sync-configsh)
7. [Verification & Troubleshooting](#7-verification--troubleshooting)

---

## 1. Architecture Overview

```text
┌──────────────────────┐       HTTPS        ┌─────────────────────────────────────────┐
│   Admin / Member     │ ─────────────────► │                 Vercel                  │
│   Browser (SPA)      │                    │  ┌───────────────────────────────────┐  │
└──────────────────────┘                    │  │ TanStack Start Client (.output/)  │  │
           │                                │  │ TanStack Router (defaultSsr:false)│  │
           │ Google Sign-In                 │  └───────────────────────────────────┘  │
           ▼                                │  ┌───────────────────────────────────┐  │
┌──────────────────────┐                    │  │ Nitro API Route (src/routes/api/  │  │
│    Firebase Auth     │ ── ID Token ─────► │  │ $.ts -> src/server/api-handler.ts)│  │
│  (Google OAuth)      │    Verified via    │  └──────────────────┬────────────────┘  │
└──────────────────────┘    Google Certs    └─────────────────────┼───────────────────┘
                                                                  │
┌──────────────────────┐       HTTPS +                            │ pg.Pool (SSL,
│    OpenWrt Router    │    Bearer ROUTER_SECRET                  │ idleTimeout: 5s,
│  (sync-config.sh)    │ ─────────────────────────────►           │ Transaction Mode
└──────────────────────┘  /api/config/*                           │ Port 6543)
                                                                  ▼
                                                        ┌─────────────────────────────┐
                                                        │   Supabase PostgreSQL       │
                                                        │   (Supavisor Pooler + RLS)  │
                                                        └─────────────────────────────┘
```

- **Frontend**: Built by TanStack Start + Vite 8 (`npm run build` → `.output/public/`) with client-rendered TanStack Router routes (`defaultSsr: false` in [`src/start.ts`](../src/start.ts)).
- **Backend API**: Unified Web-standard `/api/*` server route ([`src/routes/api/$.ts`](../src/routes/api/$.ts) → [`src/server/api-handler.ts`](../src/server/api-handler.ts)) running on Nitro.
- **Database**: [`src/server/db.ts`](../src/server/db.ts) connects to Supabase PostgreSQL via `pg.Pool` with module-level singleton reuse, serverless idle timeouts (`5s`), `@vercel/functions` `attachDatabasePool`, and TLS enabled automatically for remote hosts.
- **Authentication**: Users sign in on the client using Firebase Google OAuth (`src/lib/firebase.ts`). The server verifies the RS256 Firebase ID token cryptographically against Google's public X.509 certificates (`src/server/firebase-verify.ts`), checks the invite-only `accounts` table, and issues an `HttpOnly` HMAC-SHA256 `owrt_session` cookie signed with `SESSION_SECRET`.

---

## 2. Step 1 — Set Up Supabase PostgreSQL

### 2.1 Create a Supabase Project

1. Sign in at [supabase.com/dashboard](https://supabase.com/dashboard).
2. Click **New Project**.
3. Choose your **Organization**, enter a **Name** (e.g., `openwrt-access-manager`), and generate a strong **Database Password** (**save this password immediately**—you will need it for `DATABASE_URL` and `DIRECT_URL`).
4. Select a **Region** geographically close to your Vercel deployment region (default Vercel Serverless region is usually `iad1` / US East unless changed in Vercel settings).
5. Click **Create new project** and wait ~1–2 minutes for provisioning to finish.

### 2.2 Apply the Database Schema & RLS Policies

1. In your Supabase project sidebar, open **SQL Editor**.
2. Click **+ New query**.
3. Run [`supabase/migrations/0001_initial_schema.sql`](../supabase/migrations/0001_initial_schema.sql), [`supabase/migrations/0002_account_deletion_preserve_history.sql`](../supabase/migrations/0002_account_deletion_preserve_history.sql), and [`supabase/migrations/0003_draft_safety_and_config_snapshots.sql`](../supabase/migrations/0003_draft_safety_and_config_snapshots.sql) in order inside the SQL Editor (copy each file, paste, and click **Run**).
4. Confirm each script succeeds with no errors. They are idempotent (safe to re-run) and create:
   - **10 tables**: `accounts`, `groups`, `group_permissions`, `devices`, `router_settings`, `draft_actions`, `published_configs`, `router_sync_logs`, `router_heartbeats`, `audit_logs`.
   - **History preservation (`0002`)** and **draft conflict/snapshot columns (`0003`)** (with automatic boot-time fallback guards in `src/server/db.ts`).
   - **Indexes** for case-insensitive uniqueness and query performance.
   - **Row Level Security (RLS)** enabled on all tables with explicit `deny_public_api_*` policies and `REVOKE ALL ... FROM anon, authenticated`, ensuring Supabase's public PostgREST Data API cannot expose or mutate any table.
   - **Initial seed rows**: baseline `router_settings`, initial `published_configs` v1 matching the default OpenWrt firewall template, and bootstrap admin accounts.

### 2.3 Get Your Connection Strings (`DATABASE_URL` & `DIRECT_URL`)

> [!IMPORTANT]
> **Serverless Connection Rule (Supabase Best Practices):**
> Serverless functions on Vercel scale horizontally and create short-lived instances. Connecting directly on port `5432` under concurrency quickly exhausts Postgres connection limits. Always use the **Transaction Pooler (port `6543`)** for `DATABASE_URL` when deploying to Vercel.

1. In the Supabase Dashboard header, click the **Connect** button (or go to **Project Settings → Database → Connection string**).
2. Switch **Type** to **URI**.
3. Copy **two** URIs:
   - **For `DATABASE_URL` (Vercel Runtime):** Select **Method → Transaction pooler** (port **`6543`**). It looks like:
     ```text
     postgresql://postgres.<PROJECT_REF>:<YOUR_DB_PASSWORD>@aws-0-<REGION>.pooler.supabase.com:6543/postgres
     ```
     > **Why this works cleanly:** `src/server/db.ts` uses unnamed parameterized queries (`$1, $2, ...`) with `pg`, so it is 100% compatible with PgBouncer/Supavisor Transaction Mode on port `6543`.
   - **For `DIRECT_URL` (Migrations / Direct Admin CLI):** Select **Method → Direct connection** (if IPv6 is supported in your network) or **Session pooler** (IPv4-compatible, port **`5432`**). It looks like:
     ```text
     postgresql://postgres.<PROJECT_REF>:<YOUR_DB_PASSWORD>@aws-0-<REGION>.pooler.supabase.com:5432/postgres
     ```
4. Replace `[YOUR-PASSWORD]` with the database password you created in Step 2.1.

> [!WARNING]
> **URL-encode special characters in your DB password!**
> If your database password contains `@`, `#`, `$`, `%`, `&`, `/`, `:`, `?`, or `+`, URL-encode them (e.g., `@` → `%40`, `#` → `%23`, `$` → `%24`, `%` → `%25`) or `new URL()` / `pg` will fail to parse the connection string.

---

## 3. Step 2 — Set Up Google Authentication

### Part A: Active App Auth (Firebase Google Sign-In)

The current application authenticates users via **Firebase Authentication (Google OAuth)** on the frontend and verifies Firebase ID tokens on the backend against Google's public X.509 certificates (`https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com`)—no Firebase Admin service account private key is required.

#### 1. Create or Select a Firebase Project

1. Open [console.firebase.google.com](https://console.firebase.google.com).
2. Click **Create a project** (or select an existing project).
3. Enter a project name (e.g., `openwrt-access-manager`) and finish the wizard (Google Analytics is optional).

#### 2. Enable Google Sign-In

1. In the left sidebar, go to **Build → Authentication** and click **Get started**.
2. Open the **Sign-in method** tab.
3. Click **Google**, toggle **Enable** ON, choose a **Project support email** (your email), and click **Save**.

#### 3. Register a Web App & Copy Firebase Keys

1. Click the gear icon next to **Project Overview** → **Project settings**.
2. Scroll to **Your apps** and click the Web icon **`</>`** (**Add app**).
3. Register an app nickname (e.g., `openwrt-panel-web`). Firebase Hosting is optional—skip or uncheck it if deploying on Vercel.
4. Copy the generated `firebaseConfig` object values:
   - `apiKey` → `VITE_FIREBASE_API_KEY`
   - `authDomain` → `VITE_FIREBASE_AUTH_DOMAIN`
   - `projectId` → `VITE_FIREBASE_PROJECT_ID` **and** `FIREBASE_PROJECT_ID`
   - `storageBucket` → `VITE_FIREBASE_STORAGE_BUCKET`
   - `messagingSenderId` → `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `appId` → `VITE_FIREBASE_APP_ID`

#### 4. Authorize Your Vercel Domain in Firebase (CRITICAL)

> [!IMPORTANT]
> Without adding your Vercel URL here, Google Sign-In popups will immediately fail with `Firebase: Error (auth/unauthorized-domain)`.

1. Go to **Firebase Console → Authentication → Settings → Authorized domains**.
2. Click **Add domain** and add:
   - Your production Vercel domain: `your-project.vercel.app`
   - Any custom domain you attach: `panel.yourdomain.com`
   - (`localhost` and `127.0.0.1` are usually already included for local dev.)
3. If you also test Vercel Preview URLs, add each preview hostname when testing or switch to a custom staging domain.

#### 5. Invite-Only Access & Bootstrap Admin

- OpenWrt Access Manager is **invite-only**: signing in with a Google email that is not in the `accounts` table returns `403 Access denied`.
- Set `ADMIN_EMAIL` in your environment variables to your primary Google/Gmail address. On server boot, `ensureBootstrapAdmin` automatically inserts or promotes that email to `role = 'ADMIN'`, `status = 'ACTIVE'`.
- Once signed in as `ADMIN`, invite additional users from **Settings → Accounts & Permissions** in the web UI.

---

### Part B: Setting Up Google Auth with Supabase (Reference Guide)

> [!NOTE]
> The current codebase uses **Firebase Auth** (Part A) for sign-in and uses **Supabase** purely for PostgreSQL storage. Follow this section if you want Google OAuth configured inside your **Supabase** project (for example, if you plan to migrate authentication from Firebase to Supabase Auth or enable Supabase Auth alongside your database).

#### 1. Create Google OAuth 2.0 Credentials in Google Cloud Console

1. Open [console.cloud.google.com](https://console.cloud.google.com) and select or create a Google Cloud project.
2. Navigate to **APIs & Services → OAuth consent screen** (or **Google Auth platform → Branding / Audience**):
   - Choose **External** (unless restricting strictly to a Google Workspace org, in which case **Internal**).
   - Fill in **App name** (e.g., `OpenWrt Access Manager`), **User support email**, and **Developer contact email**.
   - Under **Authorized domains**, add `supabase.co` and your own custom/Vercel domain if applicable.
   - Add non-sensitive scopes: `.../auth/userinfo.email`, `.../auth/userinfo.profile`, and `openid`.
   - While testing, add test user emails under **Audience / Test users**, or click **Publish App** so invited users can sign in without manual Google test-user allowlisting.
3. Navigate to **APIs & Services → Credentials → + Create Credentials → OAuth client ID**:
   - **Application type**: `Web application`
   - **Name**: `Supabase OpenWrt Auth`
   - **Authorized JavaScript origins**:
     - `http://localhost:3000`
     - `https://your-project.vercel.app`
     - `https://<YOUR_SUPABASE_PROJECT_REF>.supabase.co`
   - **Authorized redirect URIs**:
     - `https://<YOUR_SUPABASE_PROJECT_REF>.supabase.co/auth/v1/callback`
       *(You can verify this exact callback URL inside Supabase → Authentication → Providers → Google.)*
4. Click **Create** and copy the **Client ID** and **Client Secret**.

#### 2. Enable Google Provider in Supabase

1. Open your **Supabase Dashboard → Authentication → Providers**.
2. Expand **Google** and toggle **Enable Sign in with Google** ON.
3. Paste your **Client ID (for OAuth)** and **Client Secret (for OAuth)** from Google Cloud Console.
4. Click **Save**.

#### 3. Configure Supabase Redirect URLs

1. Go to **Supabase Dashboard → Authentication → URL Configuration**.
2. Set **Site URL** to your production Vercel URL:
   ```text
   https://your-project.vercel.app
   ```
3. Under **Redirect URLs**, add:
   - `http://localhost:3000/**`
   - `https://your-project.vercel.app/**`
   - `https://*.vercel.app/**` *(optional if you want Vercel preview deployments to redirect back)*

#### 4. Where to Find Supabase API Keys (if integrating Supabase Auth SDK)

1. Go to **Supabase Dashboard → Project Settings → API** (or **API Keys**).
2. You will find:
   - **Project URL**: `https://<YOUR_SUPABASE_PROJECT_REF>.supabase.co` (safe for client, e.g. `VITE_SUPABASE_URL`)
   - **anon / public** (or **Publishable key**): Safe for browser SDK usage when RLS is enabled (`VITE_SUPABASE_ANON_KEY`)
   - **service_role** (or **Secret key**): **Server-only** key that bypasses RLS—never prefix with `VITE_` or expose in frontend code.

---

## 4. Step 3 — Complete Environment Secrets & Where to Find Every Key

Below is every variable defined in [`.env.example`](../.env.example), where to obtain or generate it, and whether it belongs on the client or server.

### How to Generate `SESSION_SECRET` and `ROUTER_SECRET`

Run either command twice (use **different** random values for `SESSION_SECRET` and `ROUTER_SECRET`):

```bash
# Option 1: OpenSSL (macOS / Linux / Git Bash)
openssl rand -hex 32

# Option 2: Node.js (cross-platform)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Variable Reference Table

| Variable | Visibility | Required | Exact Location / How to Generate |
| --- | --- | --- | --- |
| `DATABASE_URL` | **Server Secret** | **Yes** | **Supabase Dashboard → Connect → URI → Transaction pooler (port `6543`)**. Replace password placeholder with your DB password (URL-encoded). |
| `DIRECT_URL` | **Server Secret** | Recommended | **Supabase Dashboard → Connect → URI → Direct connection** or **Session pooler (port `5432`)**. |
| `SESSION_SECRET` | **Server Secret** | **Yes (Vercel)** | Generate with `openssl rand -hex 32` (must be ≥ 16 chars). Signs `owrt_session` cookies consistently across all Vercel serverless instances. |
| `ROUTER_SECRET` | **Server Secret** | **Yes** | Generate with `openssl rand -hex 32`. Used as `Authorization: Bearer <ROUTER_SECRET>` by your OpenWrt router (`scripts/sync-config.sh`). |
| `ADMIN_EMAIL` | **Server Config** | Recommended | Your Google/Gmail address (e.g., `you@gmail.com`). Automatically seeded as `ADMIN` on startup. |
| `FIREBASE_PROJECT_ID` | **Server Config** | **Yes** | **Firebase Console → Project Settings → General → Project ID**. Must match `VITE_FIREBASE_PROJECT_ID`. |
| `VITE_FIREBASE_API_KEY` | Client (Public) | **Yes** | **Firebase Console → Project Settings → General → Your apps → Web app → `apiKey`**. |
| `VITE_FIREBASE_AUTH_DOMAIN` | Client (Public) | **Yes** | Same `firebaseConfig` block → `authDomain` (`<project-id>.firebaseapp.com`). |
| `VITE_FIREBASE_PROJECT_ID` | Client (Public) | **Yes** | Same `firebaseConfig` block → `projectId`. |
| `VITE_FIREBASE_STORAGE_BUCKET` | Client (Public) | **Yes** | Same `firebaseConfig` block → `storageBucket`. |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Client (Public) | **Yes** | Same `firebaseConfig` block → `messagingSenderId`. |
| `VITE_FIREBASE_APP_ID` | Client (Public) | **Yes** | Same `firebaseConfig` block → `appId`. |

> [!WARNING]
> **Vite Build-Time Variable Rule:**
> Variables prefixed with `VITE_` are compiled into static JavaScript during `npm run build`.
> - Never put `DATABASE_URL`, `SESSION_SECRET`, `ROUTER_SECRET`, or any private key in a `VITE_*` variable.
> - Whenever you add or edit a `VITE_*` variable in Vercel, you **must trigger a fresh Redeploy** so Vite rebuilds the frontend bundle with the updated values.

---

## 5. Step 4 — Deploy & Configure Secrets on Vercel

This repository builds as a **TanStack Start + Nitro** application ([`vite.config.ts`](../vite.config.ts), [`vercel.json`](../vercel.json)) with unified `/api/*` server routes in [`src/routes/api/$.ts`](../src/routes/api/$.ts):

- `/api/*` requests are handled by Nitro via [`src/routes/api/$.ts`](../src/routes/api/$.ts) → [`src/server/api-handler.ts`](../src/server/api-handler.ts).
- Static client assets and app routes are built into `.output/` (`npm run build`).

### 5.1 Push Code & Import into Vercel

1. Push your repository to **GitHub**, **GitLab**, or **Bitbucket**.
2. Sign in at [vercel.com](https://vercel.com) and click **Add New... → Project**.
3. Import your repository.
4. Verify **Configure Project** settings (Nitro's Vercel preset configures output automatically):
   - **Framework Preset**: `Other` / `Nitro` (or auto-detected)
   - **Root Directory**: `./`
   - **Build Command**: `npm run build`
   - **Install Command**: `npm install` (or `bun install`)

### 5.2 Add Secrets & Environment Variables in Vercel

Before clicking **Deploy** (or under **Project → Settings → Environment Variables** afterward):

1. Open the **Environment Variables** section.
2. Add each variable from Step 3, checking **Production** and **Preview** (and **Development** if you use `vercel env pull`):
   - `DATABASE_URL` = `postgresql://postgres.<ref>:<encoded_pw>@aws-0-<region>.pooler.supabase.com:6543/postgres`
   - `DIRECT_URL` = `postgresql://postgres.<ref>:<encoded_pw>@aws-0-<region>.pooler.supabase.com:5432/postgres`
   - `SESSION_SECRET` = `<your-generated-64-char-hex>`
   - `ROUTER_SECRET` = `<your-other-generated-64-char-hex>`
   - `ADMIN_EMAIL` = `<your-admin-gmail>`
   - `FIREBASE_PROJECT_ID` = `<your-firebase-project-id>`
   - `VITE_FIREBASE_API_KEY` = `<your-firebase-api-key>`
   - `VITE_FIREBASE_AUTH_DOMAIN` = `<your-project-id>.firebaseapp.com`
   - `VITE_FIREBASE_PROJECT_ID` = `<your-firebase-project-id>`
   - `VITE_FIREBASE_STORAGE_BUCKET` = `<your-project-id>.firebasestorage.app`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID` = `<your-sender-id>`
   - `VITE_FIREBASE_APP_ID` = `<your-app-id>`

#### Optional: Add Variables via Vercel CLI

```bash
npm i -g vercel
vercel login
vercel link

# Add secrets interactively for production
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

### 5.3 Deploy & Authorize Domain

1. Click **Deploy** (or run `vercel --prod`).
2. Copy your assigned production URL (e.g., `https://openwrt-access-manager.vercel.app`).
3. **Important:** Add `openwrt-access-manager.vercel.app` to **Firebase Console → Authentication → Settings → Authorized domains** (see [Step 2, Part A.4](#4-authorize-your-vercel-domain-in-firebase-critical)).
4. Verify the backend & database connection immediately by opening:
   - `https://openwrt-access-manager.vercel.app/api/auth/config`
   Expected JSON:
   ```json
   {
     "firebaseConfigured": true,
     "projectId": "your-firebase-project-id",
     "databaseConfigured": true,
     "databaseError": null
   }
   ```
   If `"databaseConfigured": false`, inspect `"databaseError"`—it tells you whether `DATABASE_URL` is unreachable or the migration SQL has not been run yet.
5. Open `https://openwrt-access-manager.vercel.app` and sign in with your `ADMIN_EMAIL` Google account.

> [!TIP]
> **If you added or changed `VITE_FIREBASE_*` after the first deploy:**
> In **Vercel Dashboard → Deployments**, open the `...` menu on the latest deployment → **Redeploy** (leave "Use existing Build Cache" **unchecked**) so Vite rebuilds `.output/` with the new client variables.

---

## 6. Step 5 — Configure OpenWrt Router Sync (`scripts/sync-config.sh`)

Once your Vercel panel is live, configure your OpenWrt router to poll and apply published firewall/ethers configs automatically.

### 6.1 Install Required Packages on OpenWrt

SSH into your OpenWrt router (`ssh root@192.168.1.1`) and verify you have an HTTPS client (`curl` or `wget-ssl`) and SHA-256 tool (`sha256sum` or `openssl-util`):

```sh
opkg update
opkg install curl ca-bundle coreutils-sha256sum
```

*(Note: BusyBox on most modern OpenWrt builds already includes `sha256sum` and `uclient-fetch`/`wget`. Installing `curl` + `ca-bundle` ensures reliable HTTPS TLS validation against Vercel.)*

### 6.2 Copy `scripts/sync-config.sh` to the Router

From your workstation:

```bash
scp scripts/sync-config.sh root@192.168.1.1:/root/sync-config.sh
ssh root@192.168.1.1 "chmod +x /root/sync-config.sh"
```

### 6.3 Configure `ACCESS_MANAGER_URL` and `ROUTER_SECRET`

[`scripts/sync-config.sh`](../scripts/sync-config.sh) reads two environment variables (with fallback defaults in lines 15–16):

- `ACCESS_MANAGER_URL` — Your Vercel deployment URL without a trailing slash (e.g., `https://openwrt-access-manager.vercel.app`)
- `ROUTER_SECRET` — Exact same secret you added in Vercel Environment Variables

Create a small protected wrapper script on the router so secrets stay in one `chmod 600` file rather than editing the script itself:

```sh
cat << 'EOF' > /root/openwrt-sync-env.sh
#!/bin/ash
export ACCESS_MANAGER_URL="https://openwrt-access-manager.vercel.app"
export ROUTER_SECRET="PASTE_YOUR_EXACT_ROUTER_SECRET_HERE"
exec /root/sync-config.sh "$@"
EOF
chmod 700 /root/openwrt-sync-env.sh
```

### 6.4 Test Manually Before Enabling Cron

1. **Test full sync:**
   ```sh
   /root/openwrt-sync-env.sh
   ```
   What the script does automatically:
   1. Calls `GET /api/config/version` with `Authorization: Bearer $ROUTER_SECRET`.
   2. If the remote SHA-256 hash matches `/tmp/access-manager/last_config_hash`, sends a telemetry heartbeat and exits `0`.
   3. Otherwise downloads `/api/config/firewall?download=true` and `/api/config/ethers?download=true`.
   4. Validates syntax (`uci show` check + rejects HTML error pages) and verifies combined SHA-256 checksum.
   5. Backs up `/etc/config/firewall.bak` and `/etc/ethers.bak`, writes the new configs, and reloads `firewall` + `dnsmasq`.
   6. Runs a WAN connectivity check (`ping 1.1.1.1` / `8.8.8.8`). **If internet connectivity fails, it automatically rolls back to `.bak`, reloads services, and reports `rolled_back` to the panel.**
   7. Saves the new version & hash and reports `applied` + a telemetry heartbeat.

2. **Test heartbeat-only mode:**
   ```sh
   /root/openwrt-sync-env.sh heartbeat
   ```

3. **Check in the Web UI:** Open **Router & Syncs** in your Vercel web panel. You should see the latest heartbeat telemetry (uptime, OpenWrt version, applied config version, WAN status, CPU/memory/disk) and sync status logs.

> [!NOTE]
> If you are testing in a lab router **without WAN internet access** (so `ping 1.1.1.1` fails), you can temporarily pass `SKIP_CONNECTIVITY_TEST=1` in `/root/openwrt-sync-env.sh`. Never leave `SKIP_CONNECTIVITY_TEST=1` enabled in production, as it disables automatic rollback protection.

### 6.5 Automate via OpenWrt Cron

Schedule config sync every 5 minutes (and optionally heartbeat every minute):

1. Run `crontab -e` on the router (or open **LuCI → System → Scheduled Tasks**):
   ```cron
   */5 * * * * /root/openwrt-sync-env.sh >> /tmp/sync-config.log 2>&1
   ```
2. Ensure cron is enabled and running:
   ```sh
   /etc/init.d/cron enable
   /etc/init.d/cron restart
   ```
3. Inspect logs anytime:
   ```sh
   cat /tmp/sync-config.log
   ```

---

## 7. Verification & Troubleshooting

| Symptom / Error | Cause | Fix |
| --- | --- | --- |
| `Firebase: Error (auth/unauthorized-domain)` | Your Vercel hostname is not authorized in Firebase. | Add `your-app.vercel.app` (and any custom domain) to **Firebase Console → Authentication → Settings → Authorized domains**. |
| `403 Access denied for <email>` on login | Invite-only allowlist blocked an uninvited Google account. | Add the email as `ADMIN_EMAIL` in Vercel env vars (and redeploy/reboot) or invite the user from **Settings → Accounts** as an existing `ADMIN`. |
| `SESSION_SECRET` missing or `< 16` chars in production | `SESSION_SECRET` is required when `NODE_ENV=production` or `VERCEL=1` so sessions remain valid across serverless instances. | Set `SESSION_SECRET` (≥ 16 chars, `openssl rand -hex 32`) in Vercel Environment Variables and redeploy. |
| `/api/auth/config` shows `"databaseConfigured": false` | Missing `DATABASE_URL`, wrong DB password, or un-encoded special characters. | Verify `DATABASE_URL` in Vercel (Transaction Pooler port `6543`), URL-encode special password characters, and redeploy. |
| `"schema tables are missing"` | `0001_initial_schema.sql` was not executed on Supabase yet. | Run `0001_initial_schema.sql`, `0002_account_deletion_preserve_history.sql`, and `0003_draft_safety_and_config_snapshots.sql` in **Supabase Dashboard → SQL Editor**. |
| `MaxClientsInSessionMode` or connection limit errors | Using Session Pooler (`5432`) or Direct DB under serverless traffic. | Switch `DATABASE_URL` to Supabase **Transaction Pooler (port `6543`)**. |
| Updated `VITE_FIREBASE_*` in Vercel, but frontend still uses old config | `VITE_*` variables are embedded at build time. | Trigger a **Redeploy** in Vercel with build cache disabled. |
| Router gets `401` / `403` / `503` on `/api/config/*` | `ROUTER_SECRET` mismatch or missing on Vercel. | Ensure `ROUTER_SECRET` in Vercel matches `ROUTER_SECRET` in `/root/openwrt-sync-env.sh` character-for-character. |
| Router reports `SHA256 checksum mismatch` | Missing `sha256sum`/`openssl` or truncated download. | Install `coreutils-sha256sum` or `openssl-util` and `curl` + `ca-bundle` on OpenWrt. |
