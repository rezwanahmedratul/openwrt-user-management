# ADR-0006: Three-Role RBAC Model (`ADMIN`, `MANAGER`, `MEMBER`) and Admin-Only Config Preview

- **Status**: Accepted
- **Date**: 2026-12-07

## Context

Previously, the system had two roles (`ADMIN` and `MEMBER`). Two domain tensions surfaced:
1. `MEMBER` accounts with `MANAGE` permission on a `Group` could both manage `DEVICE`s and edit the `Group`'s name, description, and schedule (`PATCH /api/groups/:id`), even though some operators should only toggle/manage `DEVICE`s inside an existing `Group` without altering its schedule.
2. `GET /api/config/preview` and `GET /api/config/versions*` were accessible to all authenticated accounts, exposing the global `/etc/config/firewall`, `/etc/ethers`, `Base Firewall Template`, `Ungrouped` `DEVICE`s, and other `Group`s outside a non-admin's assigned scope.
3. Meanwhile, `Router Heartbeat` telemetry on the Overview dashboard is helpful for all household/operator roles to see whether the router is online and synced.

## Decision

1. **Rename the previous `MEMBER` role to `MANAGER`** (migrated via `supabase/migrations/0002_manager_and_member_roles.sql`), preserving its ability to edit assigned `Group`s (`PATCH /api/groups/:id` when `MANAGE`), manage `DEVICE`s in assigned `Group`s, undo/redo its own `Draft Action`s, and publish.
2. **Introduce a stricter `MEMBER` role** with per-`Group` `VIEW`/`MANAGE` permissions that can manage `DEVICE`s and publish when granted `MANAGE`, but **cannot** edit `Group` metadata or schedules (`PATCH /api/groups/:id` is restricted to `ADMIN` and `MANAGER`).
3. **Restrict `/preview`, `GET /api/config/preview`, and `GET /api/config/versions*` strictly to `ADMIN`**, preserving the group-scoped privacy boundary.
4. **Keep `Router Heartbeat` visible on the Overview dashboard for all roles** (`ADMIN`, `MANAGER`, `MEMBER`), keep `/router` sync logs `ADMIN`-only, and allow `ADMIN` plus `MANAGER` (with at least one `MANAGE` group) to queue or cancel a **Reboot Request** (see [ADR-0011](./0011-piggybacked-router-reboot-request.md)). `Simulate Sync` has been removed from both Android and Web.

## Consequences

- Existing `MEMBER` accounts are automatically migrated to `MANAGER` with zero permission loss.
- Non-admin accounts never see global firewall templates, `Ungrouped` devices, or other groups' MACs/names.
- New invitees default to the stricter `MEMBER` role unless an `ADMIN` explicitly assigns `MANAGER` or `ADMIN`.
