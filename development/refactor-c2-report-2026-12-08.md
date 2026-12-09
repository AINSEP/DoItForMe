# Wave 2 · C2 embedded editor cycle · 2026-12-08

C2.1 was already implemented by the M3 extraction and present at the requested
branch tip, `fd81d464033e8714fb192dd418365a2ee14691e4`. The only change on
`codex/rf-c2` is this report. The trusted gate base was `70849242`.

## Steps

| Commit | Cut | Edges removed | Gates and fixtures | Tests | Guard counts (general / R1d / storage) |
| --- | --- | --- | --- | --- | --- |
| `67f5cf14` (existing M3) | C2.1 | Sheet → Editor (type) and the direct Editor → Sheet (dynamic). The lazy workbook load moved to host composition. | Passed with the M3 lease, per the [M3 report](refactor-finish-m3-report-2026-12-08.md) | Not run by M3 | 587 / 329 / 114 → 505 / 324 / 114 (M3 as a whole) |
| `fd81d464` (C2 start, verified for this report) | Verify C2.1 | No further removal needed. C2 already has 0 directed cycle findings. | Passed both | 59/59 passed | 266 / 251 / 108 → 266 / 251 / 108 |

## Cycle proof

Rescanned the full maintained source graph at `985687ba` (the first parent of
`67f5cf14`) and `fd81d464` using the repository's `sourceFiles` and
`scanBoundaries`. Checked the raw dependency-cruiser 17.3.2 JSON for
`no-circular`, with type/pre-compilation dependencies enabled and the same
TypeScript config, resolver conditions and exclusions as the boundary guard.
Counted any cycle containing the editor, sheet, type leaf or host composition,
not just edges originating in those files.

| Full graph result filtered to C2 | Before M3 | C2 branch |
| --- | ---: | ---: |
| Directed `boundary/type-cycle` findings | 2 | 0 |
| Directed `boundary/runtime-cycle` findings | 0 | 0 |
| Raw dependency-cruiser `no-circular` violations | 1 | 0 |

The old circuit was `renderer/views/EmbeddedEditor.tsx` → `EmbeddedSheet.tsx`
(dynamic), then `EmbeddedSheet.tsx` → `EmbeddedEditor.tsx` (type). M3 put
`EditorControls` in `features/views-design/src/react/views/editor-ports.ts`.
That module has only type imports and declarations and no edge back to either
component. The feature editor uses the typed `EditorUi.Workbook` slot and
renders it only for a Spreadsheet snapshot. The host supplies it with
`React.lazy`, using a dynamic import of the sheet presentation and another of
the Univer adapter. The graph detects no replacement circuit. The branch-wide
scan covered 1,762 source files and 8,421 edges. Its other findings (39 directed
type-cycle edges and two directed runtime-cycle edges) are outside C2.

## Vite manifest proof

Ran `pnpm --filter difm-desktop exec vite build --manifest --outDir <scratch>`
with the normal production Vite config. The generated `.vite/manifest.json`
listed four distinct files, each with `isDynamicEntry: true`.

| Module | Emitted asset | Manifest dynamic parent |
| --- | --- | --- |
| Host `views/EmbeddedEditor.tsx` | `assets/EmbeddedEditor-DV-ZGOn-.js` | `index.html` |
| Feature `EmbeddedEditor` | `assets/EmbeddedEditor-BI7fVdYS.js` | `index.html` |
| `EmbeddedWorkbook` from `EmbeddedSheet` | `assets/EmbeddedSheet-B7w7gDGZ.js` | `index.html` |
| Univer adapter | `assets/univer-BeLVjgPL.js` | `views/EmbeddedEditor.tsx` |

Walking only the manifest's static `imports` from `index.html` reached none of
the four. Walking them from both editor entries reached neither the workbook
nor Univer. The `index.html` dynamic entries reflect where Vite bundled the
loader functions, not a startup import.

## End-state checks

- `pnpm install --frozen-lockfile` passed with Node 24.22.3 and pnpm 10.33.2.
- `DIFM_GUARD_BASE=70849242 pnpm run gates` passed. Parity stayed at 695
  with 0 classification errors. General, R1d and storage findings held at 266,
  251 and 108, respectively. Storage remained at zero raw transactions and
  statements.
- `pnpm run guards:fixtures` passed.
- `pnpm test` passed 59/59 (6 deterministic regressions, 1 headless workbook
  regression and 52 desktop tests).
- `xvfb-run -a pnpm run tool-coverage` passed. It covered all 424 executable
  tools in the 573-tool catalog, with 149 unavailable, 0 grandfathered and
  0 failures. The headless checks used the installed Chromium fallback.
- Coverage also reported one non-failing demo capability gap for inspecting a
  shared Chrome tab, outside C2.
- All 13 frozen canvas files are byte-identical to `6df26648`. No editor kernel,
  app behavior, package dependencies, guard baselines or parity files changed.

C1 and C3 were left to their own branches. No demo-script cases, evals, journeys,
headed browser runs or owner profiles were used.
