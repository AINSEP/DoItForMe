# R0c pnpm migration — 2026-12-06

DIFM now pins pnpm 10.33.2, matching Jini, and uses an isolated workspace layout without `shamefully-hoist` or `node-linker=hoisted`. The new lockfile resolves all 16 workspaces and keeps every `@jini-ai/*` package at 0.7.6. Root and desktop scripts, Cloud setup, browser mode, seed tooling, and the launcher shared by evals and journeys use pnpm. Build and typecheck invoke their preparation scripts explicitly. There were no tracked GitHub workflows.

## Dependencies made explicit

| Workspace | New declarations |
| --- | --- |
| Root | `@difm/pdf` via `workspace:*`, `@jini-ai/agent-runtime`, `@jini-ai/core`, `@jini-ai/daemon`, `@jini-ai/mcp`, `@jini-ai/platform`, `fflate`, `jsdom`, `pdf-lib`, `react`, `react-dom`, `tsx`, `yaml`, `zod` for root scripts, evals, journeys, source-only plugins, and the pnpm workspace guard |
| Desktop | `@jini-ai/integrations` and `sharp` at runtime, `playwright-core` for web-mode slide capture, and `pdfjs-dist` for Vite. Moved the already-declared `csv-parse` to production dependencies for Electron's CSV importer and task tracker. |
| Editor | `typescript`, `@types/react`, and `@types/react-dom` for its build, plus direct dev copies of its existing `react` and `react-dom` peers |
| Library and sheets | `@types/node`, `@typescript-eslint/parser`, `eslint`, and `typescript` in each workspace for independent builds and lint configuration |
| Sortable nav | `react-dom` as a peer and dev dependency, and `@types/react-dom` for its React adapter |

Pinned the sheets adapters to Univer 1.6.2 to match the existing 1.6.2 preset packages. The lockfile-only resolve otherwise picked 1.6.3 for the adapters.

## Install and packaging

- Audited registry lifecycle metadata for all 1,387 locked package versions. Allowed the build hooks for `electron-winstaller`, `esbuild`, `fsevents`, and `protobufjs`, plus the requested `electron` and `sharp` entries. Ignored the Tesseract funding-message hook. Electron 43.8.13 has no install hook and downloads its binary on first desktop launch when needed. Electron Builder resolves that same pinned version and downloads its target distribution for packaging.
- Electron Builder 26.18.0 has an isolated pnpm dependency collector. The desktop build resolves Excalidraw fonts from the installed package instead of a root path. The packaged Antigravity adapter receives its Jini MCP functions from the main process because it lives outside `app.asar`.
- **Use Node 24 in Codex Cloud.** Engine-strict exposed the existing `html2canvas-pro@2.6.6` requirement. The migration keeps that dependency rather than downgrading the canvas renderer. Lock resolution reported peer warnings for Excalidraw's older Radix packages with React 19, and for Jini diagnostics/platform expecting parse5 7 with the app's parse5 8. No resolution overrides were added.

## Local verification

`pnpm install --lockfile-only` succeeded. The source scan covered 1,198 tracked JS, TS, and stylesheet files across all manifests and found no remaining undeclared literal imports. `node --check` passed on all 14 changed JS/TS files. No full install, build, lint, typecheck, gates, packaging, suites, evals, journeys, browser hand-checks, or browser downloads ran locally. Frozen install and gates remain for Cloud, and installer smoke checks remain for their target OSes.
