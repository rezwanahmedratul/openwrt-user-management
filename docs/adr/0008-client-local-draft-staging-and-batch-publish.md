# Client-Local Draft Staging and Atomic Batch Publish

Changes to **DEVICE**s, **Group**s, **Base Firewall Template**, and **Allow All Mode** are staged strictly in client memory (React context on web, repository/ViewModel state on Android) with zero database writes or network round-trips until an operator explicitly clicks **Publish**. Clicking **Publish** sends the ordered list of local mutations (`operations`) to `POST /api/config/publish`, which applies them transactionally against the latest server state (checking RBAC and entity constraints) and generates a new immutable **Published Config** version; **Account** management and historical **Published Config** **Apply** remain immediate server writes.

## Considered Options

- **Database-backed `draft_actions` stack with server-side Undo/Redo** *(previous ADR-0002 approach, dropped)*: Rejected because persisting every individual toggle or form edit in Postgres adds round-trip latency on every change, leaves unrequested partial edits in the database across closed browser sessions, and complicates multi-operator state when instant local editing is desired.
- **Persistent browser/device storage (`localStorage` / DataStore) across closes**: Rejected because closing the browser or killing the app is expected to discard unpublished edits cleanly, while in-memory staging keeps editing instantaneous and simple without stale local state lingering across sessions.
- **Uploading a full `PublishedConfigSnapshot` on Publish**: Rejected because `MANAGER` and `MEMBER` accounts with `MANAGE` permission lack visibility into `Ungrouped` **DEVICE**s and other **Group**s, so they can only submit scoped entity operations rather than a whole-router snapshot.

## Consequences

- **Zero-latency editing & client-side preview**: Mutations update UI state, **Undo/Redo** stacks, and **ADMIN** `Config` `firewall`/`ethers` previews/diffs instantaneously in memory.
- **Publish button & Draft History UX**: **Publish** is gated on an actual rendered `firewall` or `ethers` diff against the latest **Published Config** (so metadata-only or empty-**Group** edits do not surface **Publish** until config output changes), while **Draft History** (with **Undo**, **Redo**, and a confirmation-gated **Discard** button) remains accessible whenever any local **Draft Action** exists.
- **Merge-friendly conflict handling**: `POST /api/config/publish` applies queued `operations` on top of the current database state inside a single transaction—allowing non-overlapping edits from concurrent operators to succeed while returning `409 Conflict` (preserving the client's local edits in memory) if a referenced entity was deleted, violates uniqueness, or permission was revoked.
- **Bulk Import & duplicate checks**: Duplicate checks evaluate against the effective merged local state first (with minimal hidden-group server checks for `MANAGER`/`MEMBER`), and Bulk Import stages validated **DEVICE**s locally until **Publish**.
