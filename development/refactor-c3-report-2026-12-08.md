# Wave 2 · C3 editor cycle cuts · 2026-12-08

Started at `e253e8003763de0a2d0c934060fabbae63a93fbd` on `codex/rf-c3`, as requested. The prescribed trusted guard base was `70849242abdab034cac7a2bdf31d80267305fba7`. This starting tip already incorporated C1/C2, so the brief's 266 / 251 / 108 reference is higher than the starting tip's recorded allowances (229 / 248 / 108).

| Commit | Cut | Directed edge removed or redirected | Gates | Guard fixtures | Tests | General / R1d / storage |
| --- | --- | --- | --- | --- | --- | --- |
| `e253e800` | Starting measurement | None | Nine inherited strict findings at the prescribed base | — | — | 229 / 248 / 108 (checked-in allowances) |
| `8c1f3980` | C3.1, EditorTranslate type-only leaf | `images.tsx → toolbar.tsx` (type) | Blocked by the same nine inherited findings | Pass | 70/70 | 227 / 248 / 108 |
| `7175bad8` | C3.2, shared toolbar primitives leaf | `word-tools.tsx → simple-controls.tsx` (runtime) | Blocked by the same nine inherited findings | Pass | 70/70 | 225 / 248 / 108 |

Each cut ran `DIFM_GUARD_BASE=70849242 pnpm run gates`, `pnpm run guards:fixtures` and `pnpm test` before its commit. The only non-editor implementation diff removes four exact retired C3 rows from the working guard allowance. No allowance, ceiling, guard, or trusted baseline was added, raised, or recaptured.

## Cycle and compatibility proof

Scanned all maintained sources with the repository's `sourceFiles` and `scanBoundaries`, then checked dependency-cruiser 17.3.2's raw `no-circular` output with pre-compilation/type dependencies enabled and the repository's resolver conditions, TypeScript config and exclusions.

| Full source graph | Start | C3.1 | C3.2 |
| --- | ---: | ---: | ---: |
| Maintained source files | 1,778 | 1,779 | 1,780 |
| Normalized edges, including external edges | 8,500 | 8,503 | 8,508 |
| Editor strongly connected components | 2 | 1 | 0 |
| C3 directed participation edges | 4 | 2 | 0 |
| `boundary/type-cycle` participation edges | 2 | 0 | 0 |
| `boundary/runtime-cycle` participation edges | 2 | 2 | 0 |
| dependency-cruiser `no-circular` violations, repository-wide | 2 | 1 | 0 |

- C3.1 moved the unchanged `EditorTranslate` alias into import-free `presentation-types.ts`. Images no longer imports the toolbar, while the toolbar still uses the image helpers and re-exports the type for compatibility.
- C3.2 moved `ToolMenu`, `ToolButton` and `MenuAction` verbatim into `tool-primitives.tsx`. Both toolbars import the leaf, as does the document-level find menu. The leaf imports only React and the chevron icon module, which imports only React. Neither leaf has a path back to its consumers. The original forward edges remain where useful, but no longer participate in a cycle.
- `packages/editor/src/index.ts` is byte-identical. Existing formatting, image and comment code and exports stay intact. Checked all three moved control declarations and the type alias against their original bytes. No external caller edits, manifest changes, workspace dependency changes, parity edits, or changes to the 13 frozen canvas files (verified byte-for-byte against `6df26648`).

## End-state checks and outstanding work

- `pnpm install --frozen-lockfile` passed with Node 24.22.3 and pnpm 10.33.2. Both gate runs reached the general guard after parity (695 routes and IPC actions, 0 classification errors), transport and tool checks, desktop typecheck/build, web build and feature conformance. The standalone playbook check passed.
- The strict general guard at `70849242` reports nine inherited `why/lost-rationale` findings. These were already present on `e253e800` before any C3 edit. They concern desktop command files (`mcp.ts`, `navigation.ts`, `tool-errors.ts`), `evals/lib/demo-fixture.mjs`, `evals/run.mjs`, `packages/commands/src/index.ts` and `packages/contracts/src/nav/model.ts`. They were left outside C3 scope. The general guard's early exit skips the R1d and storage subchecks, so both were run directly against the same base and passed (248 R1d findings, 108 storage schema entries, zero raw transactions and statements).
- `xvfb-run -a pnpm run tool-coverage` passed on an unchanged retry. It covered 420/420 executable tools from a 569-tool catalog, with 149 unavailable, 0 grandfathered and 0 failures. The first run had the previously documented SQLite lock at the Sheets fixture seed write (`behavior-c.test.mjs`), resulting in 14 uncovered tools and one failed suite. The retry passed the fixture without a code or policy change. One non-failing demo capability gap remains for shared Chrome tab inspection.
- No Jini edits, demo-script cases, AI evals, journeys, headed runs, or macOS checks.
