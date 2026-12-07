# R1c — Normalize first-party command registration

- Depends on R1b. Convert domain by domain before extraction. Keep `packages/commands` as the horizontal kernel and the Jini ToolRegistry as its projection, never a second first-party registry.
- Own `main/commands/{actions,aliases,legacy,service}.ts`, `features/command-gate/main`, first-party contributors and their app bindings. Do not create feature workspaces in this pass.
- Normalize first-party definitions to `command()`. Stage per-domain contributors for each future `@difm/<f>/tools` export and `main/composition/slices/<f>.ts`. Hand off command contributions to Extensions through composition.
- Handlers depend on typed domain ports, not transports or concrete adapters. Preserve JSON normalization, conditional UI-only behavior and native binary/opaque output.
- Preserve IDs/aliases, visibility, caller, defaults, output envelopes, timeouts, startup guidance, failures and existing read/list and active-context coverage.
- Preserve risk, approval revisions and true undo inverses, including dynamic grants and phone, messaging and scheduled callers. Keep external plugin/MCP validation separate.
- Use domain Zod schemas. Keep legacy validation for unconverted inputs. Remove direct AJV and ajv-formats only after verifying the last consumer is gone or equivalent.
- Own parity JSON and `development/scripts/{check-route-tool-parity.ts,parity-inventory.ts,check-turn-one-tools.mts}`. Teach detectors the final declaration forms and new package roots without losing route/channel variants or human-only exemptions.
- Done when first-party registration is single-source, surviving bridges are explicit and command/undo/AI parity is unchanged. Keep frozen paths unchanged.
- Mac: only `node --check` on applicable touched files. Report counts, exceptions and pending Cloud/owner scenarios in `development/`. Do not push.
- **One registry (Tovu review, playbook §3b):** a feature's "procedures" ARE its `./tools` command catalog, zod-checked. Do not build a second procedure registry. The app's one dispatcher mounts that catalog on IPC, browser HTTP and MCP, so the UI and the AI share the same actions. Only non-command channels (streams, events) are mounted as narrow transport ports.
