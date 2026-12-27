# ADR-0011: Piggybacked Router Reboot Request with Pre-Reboot Ack

- **Status**: Accepted
- **Date**: 2026-12-27

## Context

Operators want to reboot the OpenWrt router from the Android app without SSH access or opening inbound ports on the home router. Because the router sits behind NAT and already polls `GET /api/config/version` via `scripts/sync-config.sh` on a cron schedule, a pull-based mechanism is required. We also want to avoid adding extra polling requests on Vercel Free Tier or risking infinite reboot loops / surprise reboots after an outage.

## Decision

1. **Single-pending state on `router_settings`** (via `supabase/migrations/0004_router_reboot_requests.sql`): Store nullable `pending_reboot_id`, `pending_reboot_requested_at`, `pending_reboot_expires_at`, `pending_reboot_by_id`, and `pending_reboot_by_label` columns directly on the existing single-row `router_settings` table (`id = 1`), matching the `allow_all_until` pattern in [ADR-0010](./0010-timed-allow-all-server-expiry.md).
2. **Piggyback onto `GET /api/config/version`**: Return `rebootRequest: { id, requestedAt, expiresAt } | null` alongside `{ version, hash }`, lazily clearing expired rows so stale requests never fire after an outage. ETag generation automatically reflects pending reboot state changes.
3. **Pre-reboot acknowledgment (`POST /api/config/reboot-ack`)**: `scripts/sync-config.sh` completes any pending `Published Config` sync and heartbeat first, then posts `{ id }` to `/api/config/reboot-ack` (`ROUTER_SECRET` Bearer auth). The server atomically clears the matching non-expired row and logs `router.reboot_acknowledged`. The script executes `sleep 2 && reboot` **only** if the ack returns HTTP `2xx`, preventing reboot loops if connectivity drops or the request was cancelled/expired.
4. **Immediate RBAC-gated operator endpoints**: `POST /api/router/reboot` (creates a 10-minute TTL request; returns `409 Conflict` if one is already pending) and `DELETE /api/router/reboot` (cancels it) are immediate server mutations—not client-local **Draft Action**s—restricted to `ADMIN` and `MANAGER` with at least one `MANAGE` **Group Permission** (`MEMBER` denied). Pending state is returned on both `GET /api/settings/access-control` and `GET /api/admin/settings`.
5. **2-minute cron interval**: Reduce the documented `sync-config.sh` cron cadence from `*/5 * * * *` to `*/2 * * * *` (and provide an optional `reboot-check` mode in the script for lighter polling if desired).

## Consequences

- Existing routers must update `/root/sync-config.sh` (and optionally their crontab to `*/2 * * * *`) to act on reboot requests; older scripts ignore the extra JSON field safely.
- Existing Supabase instances must run `supabase/migrations/0004_router_reboot_requests.sql`.
- Maximum wait time for a reboot on the default 2-minute cron is ~2 minutes; requests expire after 10 minutes (5 missed polls).
