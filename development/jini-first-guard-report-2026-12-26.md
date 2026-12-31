# Jini-first pull-request check, 2026-12-26

## What changed

- The `gates` job runs `jini-first check --base origin/main` on non-draft pull requests (`@jini-ai/devops` 0.7.57, already installed).
- `jini-first.guard.json` lists 313 source files under the app-local exceptions as copies (323 before 10 files that no longer exist were dropped on 2026-12-30). `jini-first.allow.json` and `jini-gaps.json` are empty.
- All 51 entries in `app-local-allowlist.json` have a `jiniGap`: 27 `switch pending`, 10 `missing in Jini`, 14 `app-only`. The 37 that are not app-only expire on 2027-01-31.
- `scripts/check-generic-placement.mjs` fails an empty `jiniGap`, a past `expires`, and a missing `expires` outside app-only.

## What the check catches

Probed against a base that already contains the guard files.

| Change | Result |
| --- | --- |
| New export `createNoteStore` in a listed file | caught |
| New export `parseCron`, `createToolRegistry` or `mergePdfs` in a listed file | **not caught** |
| New export `addMemoryNote` or `sendSlackMessage` in a listed file | **not caught** |
| Key added inside an existing exported object in a listed file | **not caught** |
| Method added to an existing exported class in a listed file | **not caught** |
| New non-exported function, or a key in a new exported object | **not caught** |
| New export in an existing file that is not listed | **not caught** |
| New file `helper.ts` or `parse-cron.ts` in a listed folder | **not caught** |
| New `croner` dependency | caught |
| `setInterval` in a new file or a listed file without template literals before it | caught |
| `setInterval` or a webhook URL after a `${}` template literal | **not caught** (Jini bug below) |
| Adding a copy entry or a waiver in the same PR | caught: needs owner approval |
| Removing a copy entry in the same PR | ignored: policy is read from the base |

An export is reported only when the name matches the catalog strongly: 1,044 of the 4,980 camelCase names in the manifest do.

Other limits:

- The copy list matches exact file paths. A source file added later under a listed folder is not on it.
- Fifteen entries have no source file (skills and manifests), so the copy list cannot cover them.
- Markdown, JSON other than `package.json`, CSS and test files are not scanned.
- The CI step passes no label events, so `jini-gap-approved` cannot waive anything. `ownerIds` is empty.

## Remote feature branches

Same result today and with the guard files placed on each branch's merge base.

- `feat/jini-calendar-1223`: no findings.
- `feat/jini-pdf-1223`: 7 new dependencies: `@napi-rs/canvas`, `@pdf-lib/fontkit` and `dejavu-fonts-ttf` in both `apps/desktop` and `features/documents`, plus `pdfjs-dist` in `features/documents`.
- `feat/jini-slides-1223`: 1 new dependency, `parse5` in `packages/contracts`.

All three are far behind `main`; the simulation does not show what a rebase would add.

## Jini changes needed

1. JINI GAP: `jini-first check` signal scan must rescan template continuations. `sourceSignals` in `dist/jini-first/findings.js` uses the TypeScript scanner without `reScanTemplateToken`, so code after a `${}` literal is read as template text. Reproduce: a template literal with a substitution on line 1 and `setInterval(() => {}, 1)` on line 2 gives 0 findings; swapped, 1.
2. JINI GAP: `jini-first check` should accept the `Jini-check: JINI GAP: <spec>` trailer. It fails it as "needs an added import", but `check-jini-first-diff.mjs` asks for that trailer.

## Open decisions

- This pull request fails its own new step: `jini-first.guard.json: new exceptions need the owner-applied jini-gap-approved PR label`. No label can satisfy it until the file is on `main`.
