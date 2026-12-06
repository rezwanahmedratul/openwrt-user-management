# Draft-and-Publish Config Model with Undo/Redo

Changes to **DEVICE**s, **Group**s, **Base Firewall Template**, and **Allow All Mode** edit a mutable draft state in the database rather than immediately updating the router-facing configuration. An explicit **Publish** action generates an immutable **Published Config** snapshot (containing both the rendered `firewall`/`ethers` files and a structured state snapshot) and increments the config version that the OpenWrt router polls, while **Undo/Redo** operates strictly on the unpublished **Draft Action** history.

## Considered Options

- **Immediate auto-publish on every toggle**: Rejected because accidental edits or multi-step batch changes would immediately propagate to the router without review or undo/redo.
- **Undo/Redo across published config versions**: Rejected because once a **Published Config** is exposed to the router, reverting must create a new monotonic version rather than silently rewriting history; **ADMIN** accounts instead revert by applying a previous **Published Config** snapshot as a new version.

## Consequences

- The UI indicates unpublished draft state, supports `Ctrl/Cmd+Z` and `Ctrl/Cmd+Shift+Z` shortcuts, and provides Config Preview/Diff plus a version history list on the Config page.
- **Undo/Redo** is DB-backed on unpublished **Draft Action**s (`ADMIN` can undo/redo any unpublished step; `MEMBER` with `MANAGE` can undo/redo only their own steps while they still hold `MANAGE` on affected **Group**s; an action undone by an `ADMIN` can only be redone by an `ADMIN`).
- Out-of-order Undo/Redo is blocked (`409 Conflict`) if a newer active **Draft Action** touches the same entity or if restoring a record would violate uniqueness; updates apply field-level deltas, and `group.delete` undo restores **Group Permission**s and only re-attaches **Ungrouped** **DEVICE**s.
- Publishing or applying a previous **Published Config** version clears `draft_actions` completely; within an active draft session, undoing back to a clean router diff keeps **Redo** available until a new edit or publish occurs, while **Publish** stays gated on an actual `firewall`/`ethers` diff.
