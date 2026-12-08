# Server-Side Expiry and Publish Eligibility for Timed Allow All Mode

**Allow All Mode** supports role-capped timed expirations (`1, 2, 3, 6, 8, 12` hours, or a chosen date and `12-hour AM/PM` time capped at 7 days for **MANAGER** and 3 days for **MEMBER**, with server backwards-compatibility for `days` presets) staged as client-local **Draft Action**s and enforced by the server (`allow_all_until`, `allow_all_set_by_role`) rather than OpenWrt UCI schedule rules on `config forwarding`. On **Publish**, relative duration presets resolve from the publish timestamp, `settings.update` is eligible to publish even when `/etc/config/firewall` text is unchanged (e.g., extending an already-active window), non-**ADMIN** requests obey a maximum-wins rule (`409 Conflict` if shortening a live timer), and `GET /api/config/version` (polled by `scripts/sync-config.sh`) plus authenticated reads atomically auto-expire due windows and publish a clean **Published Config**.

## Considered Options

- **OpenWrt UCI `start_date`/`stop_date`/`start_time`/`stop_time` on `config forwarding` or a catch-all `config rule`**: Rejected because OpenWrt UCI schedules evaluate a daily repeating time window rather than a single continuous multi-day span (such as Tuesday 6:00 PM through Thursday 11:59 PM), and supporting router-side arbitrary spans would require splitting rules or modifying `scripts/sync-config.sh` on deployed routers.
- **Immediate non-draft server writes for temporary bypasses**: Rejected to keep a single consistent **Draft Action** → **Publish** workflow across all roles (`ADMIN`, `MANAGER`, `MEMBER`) with local Undo/Redo before pushing changes to the router.
- **Keep `Publish` gated strictly on `firewall`/`ethers` text hash diffs**: Rejected because extending or shortening an active **Allow All Mode** timer leaves `config forwarding` unchanged in `/etc/config/firewall` while meaningfully changing server expiration state.

## Consequences

- Existing routers running `scripts/sync-config.sh` require zero script changes; expiration takes effect on the next poll after `allow_all_until` passes (assuming WAN connectivity to the **Server Instance**).
- Auto-expiration publishes a new **Published Config** attributed to `System (Auto-Expire)` and records a `settings.allow_all_expired` **Audit Log** entry.
- Historical **Published Config** **Apply** (`ADMIN` rollback) clears `allow_all_until` (`null`) and adopts the snapshot's boolean `allowAllMode` state so old snapshots remain restorable.
