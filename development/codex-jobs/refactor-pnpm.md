# R0c: switch DIFM from npm to pnpm (owner decision, 2026-12-06)

**Why:** pnpm's strict `node_modules` makes an undeclared import fail at once, instead of crashing the packaged app. Jini, Open Marketing and Jenzi already use pnpm, and the playbook §3b now says new apps use pnpm. This runs after R0b, which owned the manifests and lockfile, and before R1a.

## Learn from (read only)
- `/Users/la/Programming/Jenzi`: `pnpm-workspace.yaml`, `apps/desktop/package.json`. This is Electron plus electron-builder on pnpm.
- `/Users/la/Programming/Open-Marketing`: `pnpm-workspace.yaml` (`onlyBuiltDependencies`), `.npmrc` (`save-exact`, `engine-strict`).
- Jini's root `package.json` `packageManager` (pnpm 10.33.x). Never read or copy any `.npmrc` auth token.
- Search for symptoms first: `rg -n "pnpm" /Users/la/Programming/Tovu/docs/gotchas.md`.

## Do
1. **pnpm setup.** Add `packageManager: pnpm@<Jini's version>` and a `pnpm-workspace.yaml` covering `apps/*`, `packages/*` and `features/*`. Add `.npmrc` with `save-exact=true` and `engine-strict=true`.
2. **Postinstall allowlist.** pnpm 10 blocks install scripts by default. Allow every package that needs one, in `onlyBuiltDependencies`: at least electron, esbuild and sharp. Check all of them; electron must still download its binary.
3. **Internal dependencies.** Point internal deps at `workspace:*`. Keep every `@jini-ai/*` package at the same published version.
4. **Lockfile.** Generate `pnpm-lock.yaml` with `pnpm install --lockfile-only` (network is OK; no full install on the Mac). Delete `package-lock.json`.
5. **Declare what was hoisted.** Find every import that worked only because npm hoisted it. Declare it in the package that imports it: scan the imports in every workspace against that workspace's `package.json`. List each one you added in the report.
6. **Replace npm commands everywhere.** That includes:
   - root and workspace scripts;
   - `scripts/*.sh`, including `scripts/codex-cloud-setup.sh` (use `corepack enable`, then `pnpm install --frozen-lockfile`);
   - `.github/` workflows if present;
   - the dev, browser-mode, journeys and evals scripts;
   - `AGENTS.md` and the READMEs;
   - electron-builder settings.

   Replace `npm run` with `pnpm run` or `pnpm`, `npx` with `pnpm exec` or `pnpm dlx`, and `npm ci` with `pnpm install --frozen-lockfile`.
7. **Electron packaging.** Make it work without `shamefully-hoist` if you can. If it needs `node-linker=hoisted`, say exactly why in the report.

## Rules
- No local gates, lint, typecheck, build or tests. Use `node --check` only. The Cloud runs `pnpm install --frozen-lockfile` plus the gates.
- **Don't touch the main checkout's `node_modules`.** The owner's dev server runs from it on port 5176. The coordinator reinstalls it later, at a time the owner picks.
- Never use port 5176 or the owner's userData. Don't edit Jini.
- Commit with explicit `git add`. Don't push. Write the report to `development/refactor-pnpm-report-2026-12-06.md`.
