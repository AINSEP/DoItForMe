# DIFM command surface migration

Branch `codex/command-signatures`, starting at `e4861dcedc6ad83bd7ff895aad9ef552704ed5ba`. Guard comparison base `42633c47cb54a00831c71559c30eb866fd393338`.

## Before and after

Before, `search_commands` returned IDs and risk without a signature, and `get`, `find`, and `invoke` accepted an opaque input bag. After, the same scoped registry commands are in Jini's SQLite FTS5/BM25 catalog alongside the existing federated tools. Native `search_tools` returns compact signatures, and native `describe_tool` returns full metadata on demand. The command-only entries cannot be directly published or executed as Jini registry tools. `run_command` calls DIFM's registry with the original scope, command policy, approval hooks, and history access. `undo` remains a separate, interactive-only registration.

No aliases for the retired MCP tools `find`, `get`, `search_commands`, `describe_command`, and `invoke` remain. The existing command-ID compatibility map in `apps/desktop/src/main/commands/aliases.ts` is unchanged. The activity reader still interprets old tool IDs in historical records. Playbook guidance, eval definitions, and deterministic coverage now use the new names. No routes, parity entries, guard ceilings, or allowances changed.

The app-side `run_command` adapter and descriptor call-instruction adapters are temporary. Jini 0.7.8 has native discovery but no native `run_command`. See [the Jini 0.7.10 notes](jini-command-surface-needs-2026-12-08.md) for the remaining gaps, including the installed stdio bridge's generic describe instructions.

## Startup size

Measured serialized MCP names, descriptions, and schemas with `o200k_base` and the same Jini 0.7.8 startup assembler in both runs. The normalized startup snapshot uses the real renderer and tool-gap descriptors. It includes the relay tool for Codex and excludes runtime prompt text and the separately mounted result-paging tool. Counts are tokenizer measurements, not live provider billing.

| Measurement | Before | After |
| --- | ---: | ---: |
| DIFM command startup schemas | 6 | 2 |
| DIFM command descriptor bytes | 3,735 | 1,037 |
| DIFM command descriptor tokens | 886 | 233 |
| Normalized startup snapshot tokens, Claude | 3,886 | 3,229 |
| Normalized startup snapshot tokens, Codex | 4,067 | 3,410 |
| Claude turn-one schema gate, including bridge | 21/24 | 17/24 |
| Codex and Antigravity turn-one schema gate, including bridge | 22/24 | 18/24 |

## Verification

- Frozen dependency installation with the pinned pnpm 10.33.2 succeeded.
- `DIFM_GUARD_BASE=42633c47 pnpm run gates` and `pnpm run guards:fixtures` both passed. Parity classified 695 routes and IPC actions with zero errors. The unchanged guard comparison reported 229 findings in scope, with no new findings, and the playbook fixture check passed for 538 fixture names.
- Focused Node tests passed 10/10, covering calendar time behavior, field-level recovery (including nested alternatives), domain refusals, grants, approval, caller context, and undo.
- The headless model-free MCP checks returned the expected top results with signatures for all five requested phrases: `navigation.open`, `task.open`, `files.open`, `pdf.open`, and `memory.search`, in the brief's order. All executable registry examples in the fixture passed validation. The malformed `note.append` call returned its full schema, worked example, and `wrongField` correction without starting the operation.
- The initial live catalog check found three incorrect top hits (open memory, open file, search memory) and 16 missing executable examples. The fix adds indexed phrase synonyms without replacing BM25 ranking, and valid examples for the missing shapes.
- The first aggregate tool-coverage run found a domain refusal being mistaken for schema failure, interruptions while a concurrent build replaced bundled assets, and a stale Stickies receipt assertion. The gateway now preserves domain refusals. The Stickies test checks the exact existing receipt and verifies the route and live panel. The affected tests passed after the corrections and rebuild. Recomputing the same gate from passing suite and rerun evidence produced 420 covered tools, 149 unavailable rows, and zero failures across 569 catalog entries. The demo inventory still lists one gap for live shared-Chrome tab inspection.
- No demo-script cases, real engines, journeys, headed runs, or Mac checks were run.
