# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root, or
- **`GLOSSARY-MAP.md`** at the repo root if it exists: it points at one `GLOSSARY.md` per context. Read each one relevant to the topic.
- **`docs/adr/`**: read ADRs that touch the area you're about to work in.

If any of these files don't exist, **proceed silently**. Don't flag their absence; don't suggest creating them upfront. The `/domain-modeling` skill (reached via `/grill-with-docs` and `/improve-codebase-architecture`) creates them lazily when terms or decisions actually get resolved.

## File structure

Single-context repo:

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0003-tanstack-start-pg-and-cert-auth.md
│   ├── 0004-bun-runtime-and-toolchain.md
│   ├── 0005-optimistic-session-boot-and-prod-db-checks.md
│   ├── 0006-three-role-rbac-model.md
│   ├── 0007-kotlin-android-byo-server-and-pkce-auth.md
│   ├── 0008-client-local-draft-staging-and-batch-publish.md
│   ├── 0009-github-releases-in-app-updater.md
│   └── 0010-timed-allow-all-server-expiry.md
├── android/
└── src/
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0001 (tech stack and auth), but worth reopening because…_
