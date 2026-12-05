# Next.js App Router + Supabase (Prisma) + Firebase Google OAuth

We are building a web panel on Vercel's free tier that will later be paired with a native Android app (Kotlin, Flutter, or Rust). We chose **Next.js (App Router)** with **Prisma + Supabase (PostgreSQL)** for persistence and **Firebase Auth (Google OAuth)** for user authentication, while keeping a static `ROUTER_SECRET` Bearer token for OpenWrt router-to-server sync endpoints.

## Considered Options

- **TanStack Start**: Rejected because Next.js App Router has more mature zero-config Vercel free-tier deployment and Route Handlers (`/api/...`) for a mobile-ready REST API.
- **Supabase Auth**: Rejected in favor of Firebase Auth because the team prefers Google OAuth via Firebase's web and native Android SDKs, using `firebase-admin` to verify the same ID tokens across both clients.

## Consequences

- Every protected Next.js API route must verify Firebase ID tokens (or a verified session cookie derived from them) and authorize against the `ADMIN`/`MEMBER` invite list in Supabase.
- Unknown Google emails not pre-invited by an `ADMIN` are rejected on login.
