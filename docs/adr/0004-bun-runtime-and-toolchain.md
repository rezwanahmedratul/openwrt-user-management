# Bun Everywhere as Runtime, Package Manager, and Test Runner

We standardize the project on **Bun** (`bun` 1.x) across package management (`bun.lock`), local development (`bun --bun vite dev`), builds (`bun --bun vite build`), typechecking (`bunx tsc --noEmit`), testing (`bun test` via `bun:test`), and Vercel Serverless execution (`"bunVersion": "1.x"` in `vercel.json`), while keeping `pg` (`pg.Pool`) + `@vercel/functions` (`attachDatabasePool`) and `node:crypto` imports.

## Considered Options

- **Bun for local DX only, Node.js in production**: Rejected to avoid maintaining two JavaScript runtimes (`tsx` / `@types/node` locally vs. Node in production) when Vercel supports Bun natively.
- **Rewriting `src/server/db.ts` to `Bun.sql` and replacing `node:crypto` with Web Crypto**: Rejected to preserve Supavisor Transaction Mode compatibility, `@vercel/functions` `attachDatabasePool` pool lifecycle hooks, and battle-tested `pg` / `node:crypto` behavior with zero runtime rewrite risk.

## Consequences

- `tsx` and `@types/node` are removed from `devDependencies` in favor of `@types/bun` and `"types": ["bun"]` in `tsconfig.json`.
- Test files in `src/lib/__tests__/*.test.ts` use `bun:test` (`expect`, `test`) instead of `node:test` and `node:assert/strict`.
- Production deployments on Vercel run on the Bun 1.x runtime configured in `vercel.json`.
