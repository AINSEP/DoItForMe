# Builds moved from tsc to tsrs (2026-12-28)

tsrs 7.1.0-rc.2 (the pinned version) builds every target. No move to rc.4 was needed.

## Targets

`packages/{commands,mcp-oauth,memory,pdf,scheduler,sheets}`, `tsconfig.workspaces.json` (commands, contracts and eleven features), the desktop main, preload and web configs, and the dev build.

## Output comparison

Built once on the unchanged base (`e863fa57`) with TypeScript 5.9.3 and once with tsrs. Both produced the same set of files.

- JavaScript: quote style now follows the source; the `react/jsx-runtime` import lists names in a different order; `export const DesktopChatTurn = (ChatAgUiTurn);` lost its parentheses; `import sharp, {} from 'sharp'` became `import sharp from 'sharp'`; the `rewriteRelativeImportExtensions` helper takes two more optional arguments, unused by these calls. Comments are the same.
- Declarations: quote style, union and member order, `z.core.output` written as `z.infer`, `z.core.util.JSONType` as `z.JSONType`, some local aliases inlined or kept, and `| undefined` dropped on some optional properties.
- One shape difference: where the source spreads `...args: Parameters<typeof listPage>` (`features/tasks`, `TaskService.list`), tsc wrote out the named parameters and tsrs keeps the spread. The signature accepts the same calls.
- Maps: `sourceRoot: ""` is omitted and `mappings` differ. Source map positions were not checked one by one.

An export-by-export identity check over the differing declaration files, then a structural walk (readonly, optional, members, signatures) of what it flagged, found no change in meaning. The walk hit its depth limit inside some large recursive schema types; those passed the identity check or differ only in enum order.

The three known tsrs declaration mismatches (JPL 8956, 8957, 8958) do not appear in this repository's output, so no source types were written out.

## Other changes

- `tsconfig.base.json` and `packages/sheets/tsconfig.json` set `noUncheckedSideEffectImports: false`. TypeScript 7 turns it on by default and rejects the CSS imports that 5.9 accepted.
- `apps/desktop/scripts/dev-build.ts` listed `packages/notifications`, removed in `81d483e0`, so `build:dev` crashed. The entry is gone.
- The `eslint src` calls in four package scripts now run Oxlint. ESLint and Oxlint reported identical `complexity` and `max-lines-per-function` values for every function in those packages (1,412 measurements).

## Still uses `typescript` or ESLint

- Compiler API: the guard, parity, transport, coverage and i18n scripts under `development/`, `apps/desktop/scripts/{dev-build,dev-build-projects,i18n-check}`, `dialog-body.test.ts`, and `@jini-ai/devops` packaging checks.
- `@typescript-eslint/parser` needs `typescript` as a peer.
- ESLint: the guard ratchet and `apps/desktop/eslint.config.mjs` (sonarjs cognitive complexity and the `difm/*` rules Oxlint lacks). The ratchet also measures `complexity`, function length, depth and empty blocks, which Oxlint has, but it records fingerprints from ESLint's messages, so those were left in place.
- `plugins/agent/skill-sources/hermes/requesting-code-review/SKILL.md` mentions `npx tsc`; it is third-party skill text about the user's own project.

## Ran

Node 24, Linux: `pnpm run gates`, `pnpm run guards:fixtures`, `pnpm run typecheck:tsrs`, `pnpm run build:dev` twice, `node --test apps/desktop/src/main/dev-build-projects.test.ts` (4 pass). All passed. The full test suite runs in CI.
