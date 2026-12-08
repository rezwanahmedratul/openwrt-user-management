# Native Kotlin Android App with BYO-Server Chrome Custom Tab PKCE Auth

We build the Android client (`io.github.rezwanahmedratul.openwrtmanager`, display name `OpenWrt Access`) inside this monorepo under `/android` using **Kotlin + Jetpack Compose (Material 3)** targeting **Android 11+ (API 30+)**, `targetSdk = 35`, and **4 GB+ RAM** devices. Any operator can download a single prebuilt open-source APK from GitHub Releases and connect to one active self-hosted **Server Instance** URL at a time (`Account → Change`) using a **Chrome Custom Tab + PKCE one-time code handoff** into that instance's existing Firebase Web Google Sign-In, paired with **30-day sliding-refresh stateless HMAC Bearer tokens** and split single-device vs. all-devices sign-out.

## Considered Options

- **React Native + Expo**: Rejected because existing web UI components (`src/pages/*`, `src/components/*`) are DOM + Tailwind CSS and cannot be reused in React Native (only pure TS logic in `src/lib/` is shareable), while Hermes + JS runtime increases APK size (~25–45 MB) and RAM footprint (~70–130 MB).
- **PWA / Android Trusted Web Activity (TWA)**: Rejected because the user requires a native Android app with minimal memory footprint, independent APK distribution via GitHub Releases, and dynamic **Server Instance** URL configuration (a TWA is bound to a single Digital Asset Links origin).
- **Native Firebase Android SDK + Google Credential Manager** *(previously assumed in [ADR-0003](./0003-tanstack-start-pg-and-cert-auth.md))*: Rejected for BYO-Server distribution because Google Sign-In on Android requires each self-hoster to register the APK's package name and signing certificate SHA-1 inside their own Firebase Console project, breaking one-APK-for-all self-hosters and forks.
- **DB-backed per-device refresh tokens & PKCE code table**: Rejected to keep Vercel Free Tier and Supabase upgrades zero-migration for existing self-hosters; stateless 60-second HMAC-signed PKCE codes (bound to `code_challenge`) and 30-day sliding HMAC tokens require no new database tables while preserving instant global revocation via `accounts.token_version`.
- **Separate Android GitHub repository**: Rejected to keep `/api/*` contracts, domain docs, ADRs, and mobile releases synchronized in one repo; a Vercel `ignoreCommand` ensures `/android`-only commits skip web builds on Vercel Free Tier.

## Consequences

- **Zero Firebase Android setup for self-hosters**: Any deployment configured for web login works immediately with the prebuilt APK once upgraded, and the APK omits Firebase/Play Services Auth SDKs (smaller binary, lower RAM, compatible with de-Googled Android ROMs). Sign-in opens in the system browser (`Intent.ACTION_VIEW`) rather than a Chrome Custom Tab because Chrome Custom Tabs isolate `sessionStorage` and break `window.opener` during Firebase's `__/auth/handler` Google OAuth handshake.
- **Server auth contract extensions** (zero DB migrations):
  - `GET /api/auth/config` adds backward-compatible discovery metadata (`app`, `apiVersion`, `capabilities.mobilePkceAuth`).
  - `POST /api/auth/mobile-code` (with `/login?mobile=1` handoff) mints a 60-second HMAC-signed PKCE code and redirects strictly to the hardcoded allowlisted `openwrtmanager://auth/callback`.
  - `POST /api/auth/mobile-exchange` verifies `code_verifier` against `code_challenge` and issues a 30-day HMAC Bearer token.
  - `POST /api/auth/refresh` slides a valid Bearer session forward without forcing weekly re-login.
  - `POST /api/auth/logout` signs out only the current device; `POST /api/auth/logout-all` (along with **Account** disable/role change) increments `token_version` to revoke every active session globally.
- **Client runtime & UX boundaries**:
  - Android stores the Bearer token and short-TTL `pendingPkce` state (surviving process death during Chrome Custom Tab sign-in) in Android Keystore-backed encrypted storage, uses lightweight DataStore/JSON files (no Room/SQLite) for stale-while-revalidate caches matching [ADR-0005](./0005-optimistic-session-boot-and-prod-db-checks.md) plus a 5 MB OkHttp HTTP `Cache` for `ETag` / `304 Not Modified`, enforces HTTPS-only URLs in release builds, and runs zero background polling timers.
  - Bundles subsetted `Plus Jakarta Sans` and `IBM Plex Mono` (`tabular-nums`) fonts, disables dynamic wallpaper colors, renders OkHttp-cached Google `avatarUrl` profile photos with `InitialsAvatar` fallback (no `Coil`), routes Android Back from secondary screens (`Settings`, `Router`, `Audit Log`, `Account`) directly to `Overview` and clears secondary stacks on top-tab switches, fixes 6-segment MAC backspace across empty octets, and requires confirmation dialogs for top-bar `Publish`, **Discard**, and enabling `Allow All Mode`.
  - **Explicitly excluded from v1**: Home Screen Widgets / Quick Settings Tiles, Camera `Scan MAC` (6-segment MAC input + Smart Paste + Bulk Import only), Biometric App Lock, Launcher App Shortcuts, and animated screen transitions.
- **Release pipeline**: GitHub Actions runs `/android` unit tests and lint on PRs, and builds R8-minified signed universal release APKs (`.apk` + `.sha256`) plus `.aab` bundles on `android-v*` tags.
