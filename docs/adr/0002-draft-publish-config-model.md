# Draft-and-Publish Config Model with Undo/Redo

Changes to **DEVICE**s, **Groups**, **Base Firewall Template**, and **Allow All Mode** edit a mutable draft state in the database rather than immediately updating the router-facing configuration. An explicit **Publish** action generates an immutable **Published Config** snapshot and increments the config version that the OpenWrt router polls, while **Undo/Redo** operates on the draft mutation history.

## Considered Options

- **Immediate auto-publish on every toggle**: Rejected because accidental edits or multi-step batch changes would immediately propagate to the router without review or undo/redo.

## Consequences

- The UI must clearly indicate when unpublished draft changes exist (`unpublished changes` badge) and provide Config Preview/Diff against the latest **Published Config**.
- Both `ADMIN` and `MEMBER` (`MANAGE`) accounts can publish changes; **Undo/Redo** is DB-backed on the draft mutation history (`ADMIN` can undo/redo any unpublished step, `MEMBER` can undo/redo their own) and resets upon publish.
