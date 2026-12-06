# DIFM feature package setup — 2026-12-06

> **Override (Tovu review, now in playbook §3b):**
> - Wherever this doc says "procedures", read "the feature's `./tools` command catalog". There's one registry, not two.
> - The app's single dispatcher mounts it on IPC, HTTP and MCP.
> - The `@difm/source` condition is for private packages only, and CI still runs `tsc -b`.
> - The composition manifest *is* the bind-completeness list.

R1a owns the pure contracts workspace. Library–Media owns the first feature and shared setup. Later lanes copy the pilot's working configuration, not a second template. This is the implementation spec, not evidence that the package has been built or staged.

## What the precedent does today

| Path | Current resolution and what to carry forward |
| --- | --- |
| Open Marketing | `features/campaigns/package.json` declares a feature marker and an export with source types and emitted JS. Server composition consumes the package by name from a declared workspace dependency. Features and apps extend OM's root NodeNext base. Its build wrapper emits packages with `tsc -p` and bundles Studio with Vite. Studio's dev config sets the proxy-facing HMR port, not a source export condition. Its desktop packager stages real dependency files instead of relying on workspace symlinks. Reuse the boundaries and staged-artifact check, not pnpm, OM's build wrapper or its package layout. |
| DIFM Electron main | The app already declares `@difm/*` workspaces with `"*"`. Most kernels export `dist/*.d.ts` and `dist/*.js` with no source condition. The existing prebuild scripts build them before main compiles. Main is NodeNext ESM and leaves bare package specifiers intact. The sandboxed preload is compiled separately to self-contained CJS. |
| DIFM web host | `build:web` emits `dist/web/web-host/index.js` and reachable main code. The launcher runs emitted JS in Node. The web Vite middleware uses the desktop Vite config but replaces its broad filesystem allowlist and denies profile/key/database files. Neither the Node host nor its worker mappings can assume Electron. |
| DIFM renderer and package | Vite resolves npm-linked workspaces via their exports, serves the renderer in development and bundles it to `dist/renderer` with relative asset paths. Electron Builder packages `dist/**` and collects app production dependencies. Plugin and browser-companion outputs are extra resources. Existing DuckDB bindings are unpacked. |

## Workspace and package

Add `"features/*"` to root `workspaces`, retaining apps, kernels and plugins. Add `"@difm/contracts": "*"` in R1a and `"@difm/library-media": "*"` in the pilot to `apps/desktop/package.json` production dependencies, not only the root or dev dependencies. The integrator updates the single npm lockfile in the same cutover and prunes superseded dependencies/build steps only after migrating their last callers, including seed/demo and parity scripts. Do not use `workspace:*` or switch package managers.

Here is the Library–Media starter manifest. Before cutover, declare each direct runtime import in its actual owning workspace. Carry forward adapter dependencies from the absorbed package, including the existing optional native dependencies where applicable. Keep platform/vendor choices behind injected ports and keep every Jini workspace dependency at the same published version.

```json
{
  "name": "@difm/library-media",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "kind": "feature",
  "engines": { "node": ">=22.18" },
  "exports": {
    ".": {
      "@difm/source": "./src/core/index.ts",
      "types": "./dist/core/index.d.ts",
      "default": "./dist/core/index.js"
    },
    "./adapters": {
      "@difm/source": "./src/adapters/index.ts",
      "types": "./dist/adapters/index.d.ts",
      "default": "./dist/adapters/index.js"
    },
    "./tools": {
      "@difm/source": "./src/tools/index.ts",
      "types": "./dist/tools/index.d.ts",
      "default": "./dist/tools/index.js"
    },
    "./react": {
      "@difm/source": "./src/react/index.ts",
      "types": "./dist/react/index.d.ts",
      "default": "./dist/react/index.js"
    },
    "./testing": {
      "@difm/source": "./src/testing/index.ts",
      "types": "./dist/testing/index.d.ts",
      "default": "./dist/testing/index.js"
    }
  },
  "files": ["dist"],
  "dependencies": {
    "@difm/commands": "*",
    "@difm/contracts": "*",
    "@jini-ai/core": "0.7.6",
    "@tesseract.js-data/eng": "1.0.0",
    "file-type": "22.3.0",
    "tesseract.js": "7.0.0",
    "zod": "4.6.7"
  },
  "optionalDependencies": { "sharp": "0.35.5" },
  "peerDependencies": { "react": "^19.0.0" },
  "devDependencies": {
    "@types/node": "^24.13.3",
    "@types/react": "^19.2.18"
  }
}
```

Condition order is significant. Keep `@difm/source` before `types` and leave `default` last. There is no sixth CSS, contracts or worker export. Bring CSS/assets in through relative imports from their owning entry. Do not add TS `paths` or broad Vite aliases that bypass exports. Never publish/import feature internals by relative paths across workspace boundaries.

`packages/contracts` is not a feature. Give it just the `.` export with `@difm/source: ./src/index.ts`, `types: ./dist/index.d.ts` and `default: ./dist/index.js`, no feature marker, no React, Node or app imports. Zod-backed DTOs and narrow procedure/contribution interfaces can live here. Keep shared UI in the app's renderer shared layer unless it has a real horizontal package boundary. Feature packages cannot import app UI.

Absorb `packages/tasks` and `packages/library` without duplicate package names or parallel implementations. Move app-specific domain parts of notes, messaging, notifications, scheduler, sheets, PDF and editor into their owning features. Keep the reusable engines (editor, PDF, workbook, scheduler and feature-neutral delivery machinery) and cross-cutting kernels (commands, sortable-nav, memory) horizontal. Horizontal packages never import up into apps or features. Stage cross-feature migrations and contribution wiring in the app, not in horizontal barrels.

## TypeScript and launch settings

Lift the current desktop base to root `tsconfig.base.json` and have the desktop base extend it. The common settings stay independent of runtime:

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "skipLibCheck": true,
    "verbatimModuleSyntax": true,
    "erasableSyntaxOnly": true,
    "forceConsistentCasingInFileNames": true
  }
}
```

Use `features/library-media/tsconfig.build.json` for the emitted boundary:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "composite": true,
    "declaration": true,
    "declarationMap": true,
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "jsx": "react-jsx",
    "types": ["node", "react"],
    "rewriteRelativeImportExtensions": true,
    "rootDir": "src",
    "outDir": "dist"
  },
  "include": ["src/**/*.ts", "src/**/*.tsx", "src/**/*.mts", "src/**/*.cts"],
  "exclude": ["src/**/*.test.*", "src/**/*.spec.*"],
  "references": [
    { "path": "../../packages/contracts" },
    { "path": "../../packages/commands" }
  ]
}
```

Use `features/library-media/tsconfig.json` as the IDE/source project. It is never a build reference.

```json
{
  "extends": "./tsconfig.build.json",
  "compilerOptions": {
    "composite": false,
    "declaration": false,
    "declarationMap": false,
    "noEmit": true,
    "rootDir": "../..",
    "customConditions": ["@difm/source"]
  }
}
```

Set `packages/contracts/tsconfig.json` and `packages/commands/tsconfig.json` composite with declarations, `rootDir: "src"` and `outDir: "dist"`. Use `lib: ["ES2023"]` and `types: []` for contracts. R1a builds contracts as a prerequisite of app typecheck and both host builds. Include the new workspaces in the app's no-emit source/IDE configs with `customConditions: ["@difm/source"]`. Keep any host IDE project that follows feature source separate from the emitting main/web projects and allow its source root to cover the repo. Build configs and the emitted-entry typecheck use no source condition.

Create root `tsconfig.workspaces.json` as the pilot's emitted build entry:

```json
{
  "files": [],
  "references": [
    { "path": "./packages/contracts" },
    { "path": "./packages/commands" },
    { "path": "./features/library-media/tsconfig.build.json" }
  ]
}
```

Add `tsc -b tsconfig.workspaces.json` as a root `build:workspaces` script and call it from the app prebuild/typecheck setup before consumers, including a direct `build:renderer`. Keep existing legacy engine builds until they are referenced or retired. Declare the root TypeScript tool version to match the current lockfile. Copy relative CSS and non-TypeScript assets to the matching `dist` paths after compilation and before Vite production bundles. Coordinate clean runs so both `dist` and stale build info are reset together, and ignore generated outputs.

Opt into live source only in Vite serve, the IDE and explicit Node/tsx source launchers. Use `node --conditions=@difm/source --import tsx <source-entry>` for source tools and an explicit web-host dev launch (the existing compiled host entry can still be the launcher). Repeat the flags for source-mode Node children that do not inherit them. Keep `build:web` output bootable with plain Node and no flags, and keep the current Electron dev launch on freshly emitted main/workspace JS. Restart Electron main after back-end edits. Vite still serves the renderer from live feature source. Do not set a global `NODE_OPTIONS` or enable the condition in Electron Builder/production.

A source condition resolves imports, not filesystem paths. For example the OCR adapter uses `new Worker(new URL('./tesseract-worker.js', import.meta.url))`. Provide explicit relative worker entries matching source and emitted modes, and ensure a TS worker gets the correct loader or use a compiled worker behind a host-injected entry. Keep the existing two Word worker CJS outputs until both host launch paths are verified. Do not route preload through tsx.

## Vite and host composition

Extend the existing `apps/desktop/vite.config.mts` callback with these setting values, retaining its other plugins, paths and port policy:

```ts
import { defaultClientConditions, defineConfig } from 'vite'
export default defineConfig(({ command }) => ({
  // Keep the existing root, plugins, optimizeDeps, worker and server options.
  base: './',
  resolve: {
    conditions: command === 'serve' ? ['@difm/source', ...defaultClientConditions] : [...defaultClientConditions],
    dedupe: ['react', 'react-dom', 'parse5'],
    preserveSymlinks: false,
  },
  build: {
    outDir: path.join(here, 'dist/renderer'),
    emptyOutDir: true,
  },
}))
```

Keep workspace symlinks resolved to real source files for HMR. Do not explicitly prebundle feature source. In `src/web-host/vite-renderer.ts`, extend `server.fs.allow` with normalized real paths for `features/*/src/{core,react}` and `packages/contracts/src` as needed, not the whole repo or every feature adapter directory. Keep existing workspace-root filtering, profile/key/database deny rules and explicit port handling. Main/Node adapters must not enter the renderer graph.

Feature `.` exports typed Zod command/query procedure builders over domain ports, with no IPC/HTTP or import-time I/O. `./adapters` owns concrete I/O and static Node/vendor imports. `./tools` defines commands and risk using ports. `./react` has port-based hooks and views with **hooks as props**, never a hooks Provider. `./testing` exports memory doubles and `run<Port>ContractTests(factory)`; supply the same suite for memory and SQLite where persisted, including ordering, failures and transactional behavior. No production import of testing. Do not run suites in the implementation jobs or gate them automatically.

Wire each feature from `apps/desktop/src/main/composition/slices/<f>.ts`, listed once in `composition/manifest.ts`. The app mounts the same procedures on checked Electron IPC and browser HTTP, keeping event/stream mappings, sender checks, approval and redaction at their existing boundaries. Pairwise glue sits in app `composition/bridges/`. The app owns Electron and browser-host adapters, renderer routes, preload and shell. Collect typed Settings, health, extension and command contributions in composition and supply them to Admin and Extensions. React contributions are passed by the renderer shell, never imported into main or resolved by sibling packages.

## Electron Builder and shipped paths

Use the workspace as an ordinary **app production dependency**. Let Electron Builder collect it by package name. Do not include `../../features/**` in the app file set, put a package behind `extraResources` and expect a bare import to find it, or rely on repo symlinks in the artifact. For the pilot, retain the current app file set/resources and use these settings in `apps/desktop/electron-builder.yml`:

```yaml
files:
  - package.json
  - "dist/**"
  - "!**/*.map"
  - "!dist/agent-plugins/**"
  - "!dist/web/**"
  - "!dist/browser-companion/**"
extraResources:
  - from: dist/agent-plugins
    to: agent-plugins
  - from: dist/browser-companion
    to: browser-companion
asar: true
asarUnpack:
  - "**/node_modules/@duckdb/node-bindings-*/**"
  - "**/node_modules/sharp/**"
  - "**/node_modules/@img/sharp-*/**"
```

The installed Builder uses a separate production dependency collection step that searches the app and workspace roots. The ASAR rules unpack collected files, not add missing dependencies. The manifest’s npm `files` field is not a substitute for checking the Builder output. Verify from the staged application root that the package manifest and `dist` resolve on disk without the worktree, plus any DLL/dylib, OCR worker/WASM/language data, renderer assets and relative plugin resources. If workers or native children need real disk paths, unpack the worker with the assets it reads and verify that exact launch path before merging the pilot. If the dependency collector omits a workspace or ships a broken link, stage a dereferenced package closure into the builder app directory's `node_modules` with built manifests, dist and needed assets. Preserve transitive runtime, optional and architecture-specific packages and verify the same artifact checks. Do not solve this by copying the source checkout or accepting fallback resolution to root `node_modules`.

Treat Electron ABI/target architecture, ASAR paths, worker extensions (`.js` vs `.cjs`), asset copy order and optional native imports as explicit cutover risks. Do not eagerly load an optional native library from a shared barrel. Select its static adapter through the host when that capability is present, otherwise keep the existing typed missing-capability path. Use Cloud for configured gates and emitted host checks after authorized push. Have the owner verify macOS/Windows staging, OCR/media, renderer URLs, preload and AI/UI parity separately. Do not infer packaged success from local Vite or an in-tree Node launch.

## Conformance and dispatch handoff

The pilot adds `development/scripts/scaffold-feature.mjs` and a shared `development/scripts/check-feature-packages.mjs` gate. Generate the package layout and two tsconfigs from one template. Print the integration steps instead of having parallel lanes rewrite the shared lockfile, build graph or composition manifest. The integrator owns those, shared shell routes, catalogs, parity, preload and baseline transfers.

Enforce exact export keys, condition order and existing source targets. Check emitted targets after the Cloud build. Check workspace classification, real declared bare imports including type-only imports (npm hoisting is not authorization), no Electron or feature-to-feature dependencies or relative bypass, no app imports, acyclic layers, no core I/O and no Node/adapters in React. App renderer imports only the pure or React entry, and production never imports testing. Extend existing boundary, hook, parity, i18n and CSS scanners to the new paths, using exact non-growing transfers for old debt. Do not touch the [13 frozen canvas files](refactor-plan-review-2026-12-06.md#corrected-slice-map) or break their reachable entries. Keep behavior and layout unchanged, use no keychain/safeStorage, and never touch port 5176 or owner userData. Keep native signing and other true human-only exceptions as-is, and preserve commands plus read/context for user-facing controls.
