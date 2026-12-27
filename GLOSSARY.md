# OpenWrt User Management

A web-based access control panel and router sync system for managing per-device internet access on a home OpenWrt router.

## Language

**Account**:
An invite-only operator identity identified by a Google email address, assigned the **ADMIN**, **MANAGER**, or **MEMBER** role and an `ACTIVE` or `DISABLED` status.
_Avoid_: User, profile, member (when referring to all roles)

**ADMIN**:
An invite-only operator role with full control over **MANAGER** and **MEMBER** accounts, **Group** creation/deletion and **Group Permission**s, **DEVICE**s, **Ungrouped** devices, the **Base Firewall Template**, **Allow All Mode**, **Published Config** history/previews, and config publishing.
_Avoid_: Superuser, owner, root

**MANAGER**:
An invite-only operator role with **Group Permission** (`VIEW` or `MANAGE`) scoped to specific **Group**s assigned by an **ADMIN**, able to edit assigned **Group**s (name, description, schedule), manage **DEVICE**s, stage timed **Allow All Mode** (up to 7 days), and publish when granted `MANAGE`.
_Avoid_: Sub-admin, moderator, editor

**MEMBER**:
An invite-only operator role with **Group Permission** (`VIEW` or `MANAGE`) scoped to specific **Group**s assigned by an **ADMIN**, able to manage **DEVICE**s, stage timed **Allow All Mode** (up to 3 days), and publish when granted `MANAGE` without editing **Group** metadata or schedules.
_Avoid_: User, guest, editor

**DEVICE**:
A network client identified by a unique MAC address and a unique sanitized `ethers` name, belonging to at most one **Group** (or **Ungrouped**), with an internet access state (`allowed` or `blocked`).
_Avoid_: User, client, host

**Group**:
A named collection of **DEVICE**s used for bulk internet access toggling, optional local-time schedules, and **MEMBER** role-based access control.
_Avoid_: Team, role, list

**Ungrouped**:
A **DEVICE** not assigned to any **Group**, visible and manageable exclusively by **ADMIN** accounts.
_Avoid_: Default group, orphan device

**Group Permission**:
An access grant (`VIEW` or `MANAGE`) linking a **MEMBER** account to a specific **Group**.
_Avoid_: ACL, role binding, scope

**Base Firewall Template**:
The static OpenWrt UCI `/etc/config/firewall` configuration (defaults, zones, and WAN rules) onto which the generated access rules are appended.
_Avoid_: Config skeleton, raw firewall

**Allow All Mode**:
A global access state—indefinite for **ADMIN**, or timed up to 7 days for **MANAGER** and 3 days for **MEMBER**—that appends `config forwarding` (`lan` to `wan`) to the generated firewall configuration, granting internet access to all LAN **DEVICE**s regardless of individual allowlist state until turned off or expired.
_Avoid_: Bypass mode, open mode

**Draft Action**:
A reversible, unpublished client-local mutation staged in app memory (never persisted to the database) during an active editing session, cleared on **Publish**, **Discard**, or closing the browser/app.
_Avoid_: Pending commit, change log, staged edit

**Published Config**:
An immutable, versioned snapshot of the generated `firewall` and `ethers` files—and the underlying **DEVICE**, **Group**, **Base Firewall Template**, and **Allow All Mode** state (including any active expiration)—exposed to the OpenWrt router for polling and available for **ADMIN** rollback by publishing a restored version.
_Avoid_: Live state, active draft

**Router Sync Log**:
An immutable status record (`applied`, `failed`, or `rolled_back`) reported by the OpenWrt router for a specific **Published Config** version.
_Avoid_: Deploy log, sync event

**Router Heartbeat**:
A periodic telemetry report from the OpenWrt router capturing uptime, firmware version, applied **Published Config** version, resource usage, WAN status, and active lease count.
_Avoid_: Ping, health check, status poll

**Audit Log**:
An immutable historical record of operator mutations, undo/redo steps, account changes, and config publishes, preserving the author's display label even after an **Account** is deleted.
_Avoid_: Activity feed, system log, event stream

**Server Instance**:
A self-hosted deployment of OpenWrt User Management identified by its HTTPS URL that an **Account** connects to for managing **DEVICE**s, **Group**s, and **Published Config**s.
_Avoid_: Backend URL, host server, endpoint, tenant

**Reboot Request**:
A short-lived, single-pending command issued by an **ADMIN** or a **MANAGER** with `MANAGE` permission asking the OpenWrt router to reboot on its next sync check, acknowledged before shutdown or auto-expired after its time-to-live window.
_Avoid_: Restart job, power cycle event, remote shell command
