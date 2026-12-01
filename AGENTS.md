# Do It For Me: agent notes

Desktop task manager driven by chat (Electron + React), built on the published `@jini-ai/*` packages.
npm workspaces: `apps/desktop` and `packages/*`. Node >= 22.18.

## Codex Cloud
- Setup script: `bash scripts/codex-cloud-setup.sh` (apt libs for headless Electron, `npm ci`, `npm run build`).
- Gates: `npm run gates` (lint + typecheck + build).
- Unit tests: `npm test` (apps/desktop, `node --test` over `src/**/*.test.ts`).
- PDF tests: `npm test --workspace @difm/pdf`.
- Stress fixtures: `development/stress/` (see `development/stress-test-2026-11-30.md`).
- Electron in the cloud: wrap launches in `xvfb-run -a`, and always use a temp `--user-data-dir`.
- Can't be tested in the cloud: macOS/Windows packaging and signing, the Chrome native host, real engine logins (Claude Code, Codex, OpenCode), and anything that needs the owner's accounts.

## Rules
- Never use the OS keychain or Electron safeStorage.
- Never commit secrets, personal data or build output.
- Never edit Jini (`@jini-ai/*`). Report needed Jini changes in `development/` instead.
- Write a short report of what you ran and the results in `development/`.
