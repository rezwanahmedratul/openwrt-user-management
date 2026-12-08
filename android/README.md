# OpenWrt Access — Native Android Client

Open-source, low-resource native **Kotlin + Jetpack Compose (Material 3)** Android companion for **OpenWrt Access Manager** (`minSdk 30` / Android 11+, `targetSdk 35`, designed for **4 GB+ RAM** devices).

## Highlights

- **Bring-Your-Own-Server (BYO-Server)**: Connect the prebuilt APK to any self-hosted **Server Instance** URL (`https://<your-deployment>.vercel.app`) without rebuilding or bundling Firebase credentials in the APK.
- **Zero-Bloat Native Architecture**: Pure Kotlin + Jetpack Compose + OkHttp + `kotlinx.serialization` + Android Keystore (Tink AEAD) + DataStore + lightweight JSON SWR cache. No Firebase SDK, no Google Play Services, no Room/SQLite, no Hilt/Kapt, and no background polling timers.
- **Full Role-Scoped Parity**: Supports `ADMIN`, `MANAGER`, and `MEMBER` roles across all 7 views (`Overview`, `Devices`, `Config`, `Router`, `Audit Log`, `Settings`, `Account`) plus sticky Draft controls (`Draft History`, `Undo`, `Redo`, `Publish`).
- **System Browser + PKCE Auth & In-App Updater**: Authenticates against your Server Instance via Google Sign-In in the system browser (`Intent.ACTION_VIEW`), returns strictly to `openwrtmanager://auth/callback`, exchanges the short-lived PKCE code for a 30-day sliding HMAC Bearer session token stored encrypted on-device, supports split logout (this device vs. sign out all devices), and checks GitHub Releases directly with SHA-256 APK verification.

## Local Development

### Prerequisites
- JDK 17
- Android SDK (API 35 platform + build tools)
- Gradle wrapper (`./gradlew`, targeting Gradle 8.11.1) or Android Studio Ladybug / Meerkat+

### Build & Test Commands
Run from the `android/` directory:

```bash
# Run JVM unit tests (validators, RBAC, UnifiedDiff, PKCE, repository, ViewModel)
./gradlew testDebugUnitTest

# Run Android Lint
./gradlew lintDebug

# Build debug APK (allows http://10.0.2.2:3000 & http://localhost:3000)
./gradlew assembleDebug

# Build minified release APK & Play-ready AAB
./gradlew assembleRelease bundleRelease
```

### Testing Against Local Dev Server
1. Start the web/API server in the repository root on port `3000` (`bun run dev`).
2. Install the debug APK (`io.github.rezwanahmedratul.openwrtmanager.debug`) on an Android Emulator or physical device (with `adb reverse tcp:3000 tcp:3000`).
3. Enter `http://10.0.2.2:3000` (emulator) or `http://localhost:3000` (physical device with `adb reverse`) on the **Server Instance** screen.
4. Release builds enforce **HTTPS-only** (`network_security_config.xml` + client URL validator).

## Release Signing & GitHub Actions

Release builds read optional signing environment variables:

| Environment Variable | Description |
| --- | --- |
| `ANDROID_KEYSTORE_PATH` | Path to your `.jks` / `.keystore` file |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Signing key alias |
| `ANDROID_KEY_PASSWORD` | Signing key password |
| `ANDROID_VERSION_NAME` | Semver name (default `1.0.0`) |
| `ANDROID_VERSION_CODE` | Monotonic integer version code (default `1`) |

### Keystore Generation & Automated GitHub Releases
Generate a release keystore locally (one-time) if you do not have one yet:

```bash
keytool -genkeypair -v -keystore release.jks -alias openwrt-access \
  -keyalg RSA -keysize 2048 -validity 10000
base64 -w 0 release.jks
```

Push an annotated tag matching `android-v*` (e.g. `git tag android-v1.0.0 && git push origin android-v1.0.0`) to trigger `.github/workflows/android-release.yml`.

Configure these repository secrets in GitHub Settings → Secrets and variables → Actions for signed release builds:
- `ANDROID_KEYSTORE_BASE64` (`base64 -w 0 release.jks`)
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

The workflow publishes:
- Universal release `.apk`
- `.apk.sha256` checksum
- Play Store–ready `.aab` bundle

> **Vercel Free Tier Note**: Commits that only touch `android/`, `docs/`, `.github/`, `GLOSSARY.md`, or `README.md` automatically skip Vercel deployments via `scripts/vercel-ignore.sh`.
