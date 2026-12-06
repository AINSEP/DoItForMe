# R1c — Normalize first-party command registration

- Depends on R1b. Convert domain by domain before broad file moves.
- Own `packages/commands`, `main/commands/{actions,aliases,legacy,service}.ts`, `features/command-gate/main`, composition and first-party contributors.
- Keep the Jini ToolRegistry as a projection/adapter, not a second source of first-party definitions.
- Normalize first-party definitions to `command()`. Preserve `registerAction` JSON normalization and conditional UI-only checks, and `registerNativeAction` binary/opaque output.
- Preserve IDs/aliases, tool visibility, caller, output shapes, defaults, timeouts, validation, failure paths, guidance and startup visibility.
- Preserve approval and risk resolution (including dynamic grants and messaging/phone/scheduled paths), revision receipts and real undo inverses.
- Use domain Zod schemas where owned. Keep the legacy validator/bridge for any schema that cannot yet be migrated faithfully.
- Remove direct AJV and ajv-formats only after the last verified consumer. Using JSON Schema at a transport boundary is not itself a reason to delete validation.
- Own `development/scripts/{check-route-tool-parity.ts,parity-inventory.ts,check-turn-one-tools.mts}` and parity JSON edits.
- Validate analyzer recognition for the approved declaration/wrapper forms. Keep every existing channel/route/input variant and recognized exemption accounted for.
- Done when first-party registration is single-source, all surviving adapters are explicit, and command parity/undo visibility is unchanged.
- Mac verification is before/after code and manifest review plus only `node --check` when applicable. Cloud gates plus owner parity/approval scenarios remain pending.
- Record per-domain counts, validation exceptions and any request for Jini in the job report. Do not push.
