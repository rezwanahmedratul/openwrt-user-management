# OpenWrt User Management

A web-based access control panel and router sync system for managing per-device internet access on a home OpenWrt router.

## Language

**ADMIN**:
An invite-only operator role with full control over **MEMBER** accounts, **Group** permissions, **Devices**, the **Base Firewall Template**, **Allow All Mode**, and config publishing.
_Avoid_: Superuser, owner, root

**MEMBER**:
An invite-only operator role with `VIEW` or `MANAGE` access scoped to specific **Groups** assigned by an **ADMIN**.
_Avoid_: User, guest, editor

**DEVICE**:
A network client identified by a unique MAC address and a unique sanitized `ethers` name, belonging to at most one **Group**, with an internet access state (`allowed` or `blocked`).
_Avoid_: User, client, host

**Group**:
A named collection of **DEVICE**s used for bulk internet access toggling and **MEMBER** role-based access control.
_Avoid_: Team, role, list

**Base Firewall Template**:
The static OpenWrt UCI `/etc/config/firewall` configuration (defaults, zones, and WAN rules) onto which the generated access rules are appended.
_Avoid_: Config skeleton, raw firewall

**Allow All Mode**:
A global switch that appends `config forwarding` (`lan` to `wan`) to the generated firewall configuration, granting internet access to all LAN **DEVICE**s regardless of individual allowlist state.
_Avoid_: Bypass mode, open mode

**Published Config**:
An immutable, versioned snapshot of the generated `firewall` and `ethers` files exposed to the OpenWrt router for polling and download.
_Avoid_: Live state, active draft
