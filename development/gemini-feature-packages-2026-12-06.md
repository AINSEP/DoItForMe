# Gemini 4 Neon (XHigh): folder slices vs package slices (2026-12-06)

Asked neutrally (two options, no preference stated, no repo access). Prompt: scratchpad gemini-q/prompt.txt. Verbatim answer below.

### Recommendation

**Choose Option B: one workspace package per vertical feature slice (`features/<feature>` as `@app/<feature>`), with strict subpath `exports` — paired with a small, slice-agnostic set of internal layer checks (`dependency-cruiser` / ESLint) and "live source" dev resolution.**

If migration cost is off the table, Option B is materially stronger long-term for your exact setup: an ~800-file codebase that **already runs on workspace packages**, has **three execution contexts** (Electron main, browser-mode Node server, React renderer), **shares code with sister apps**, and is developed primarily by **parallel AI coding agents**.

Option A is a good stepping stone for an early single-app repo with unstable domain boundaries. In your repo, however, Option A creates architectural split-brain with the 13 existing workspace packages, leaves cross-slice and runtime boundaries enforced only by advisory lint tools, and defers an expensive second extraction when sister apps adopt those features.

---

### Why Option B Wins

| Dimension | Option A (App Folders + Lint/CI) | Option B (Workspace Packages + Subpath `exports`) |
| :--- | :--- | :--- |
| **Encapsulation** | Soft: relative deep imports compile and pass unit tests until CI/lint catches them. | **Hard**: `package.json` `exports` makes deep imports fail immediately in TypeScript, Node 22, Vite, and Vitest (`ERR_PACKAGE_PATH_NOT_EXPORTED`). |
| **Runtime isolation** (Electron vs. Browser Server vs. React) | One `apps/desktop/package.json` mixes `electron`, `react`, and Node deps; leaks rely entirely on lint rules. | Each slice declares exact deps (and omits `electron` entirely); runtime roles are separated by subpath (`./core`, `./adapters`, `./react`, `./tools`, `./testing`). |
| **No slice-to-slice imports** | Relies on `dependency-cruiser` path regexes maintained alongside the folder tree. | Structurally inspectable in `features/*/package.json` (plus TS Project References / strict dependency rules). |
| **Parallel AI agents** | Agents edit inside one 800-file app tree, often bypass lint until CI, and pay whole-app typecheck costs. | Self-contained root per slice, immediate compiler feedback on boundary violations, and fast 1–2s package-scoped `typecheck` / `test` loops. |
| **Sister-app reuse** | Requires later extraction and untangling implicit coupling to `apps/desktop`. | **Shareable by default** — sister apps can depend on the whole slice or just headless subpaths (`./core`, `./adapters`, `./tools`). |
| **Fit with existing 13 packages** | Creates split-brain (`packages/tasks` vs. `apps/desktop/src/features/tasks`). | Unified mental model: one canonical package per feature, no ambiguity over where code belongs. |

#### The Four Decisive Reasons

1. **Compiler-enforced boundaries beat CI-enforced boundaries — especially for AI agents.**
   AI coding agents optimize for the fastest passing command in their local loop (`tsc`, `vitest`). Under Option A, an agent that writes `import { helper } from '../../library/main/db'` sees green TypeScript and green tests; the violation is only discovered later if it runs `dependency-cruiser` (or worse, it suppresses an ESLint rule). Under Option B, `package.json` `exports` turns encapsulation into a **module-resolution error at edit/compile time** that no `eslint-disable` can bypass.
2. **Eliminates split-brain with your existing ~13 packages.**
   Notice the overlap in your own description: you already have workspace packages like `tasks` and `library`, while planning feature slices named `tasks` and `library`. Option A forces every developer and AI agent to constantly decide whether new code goes in the workspace package or in `apps/desktop/src/features/<x>`. Option B gives every bounded context one canonical home.
3. **True Electron / Browser-mode / Sister-app portability by construction.**
   Because every slice has its own `package.json`, you can ban `electron` from `features/*` completely. A slice that cannot import `electron` or `apps/desktop/*` is guaranteed to work identically under the Electron main process, the browser-mode local Node server, and any sister app.
4. **Superior isolation for parallel AI sessions.**
   Each agent gets a crisp workspace unit (`features/<feature>/`) with its own explicit public API (`package.json` `exports`), local test suite, and local typecheck target. Context stays bounded, blast radius is small, and accidental cross-slice coupling is blocked before PR review.

---

### Biggest Risks & Costs of Option B — and How to Mitigate Them

Naive Option B *does* have real operational traps, especially with `npm workspaces` and `tsc`-built packages. Plan for these upfront:

#### 1. Build-Step Friction & Stale `dist/` Artifacts (Biggest Day-to-Day Risk)
If ~25–30 packages must each run `tsc` before `apps/desktop` or tests see edits, React HMR breaks and **AI agents constantly chase ghost bugs caused by stale `dist/` output**.
- **Mitigation — Live Source Custom Conditions + `tsc -b`:**
  Use a custom export condition (e.g., `@app/source`) pointing directly to `.ts` source for local dev, Vite HMR, Vitest, and IDE typechecking, while keeping `dist/` for production builds and CI verification:
  ```json
  {
    "name": "@app/tasks",
    "exports": {
      "./core": {
        "@app/source": "./src/core/index.ts",
        "types": "./dist/core/index.d.ts",
        "default": "./dist/core/index.js"
      },
      "./adapters": {
        "@app/source": "./src/adapters/index.ts",
        "types": "./dist/adapters/index.d.ts",
        "default": "./dist/adapters/index.js"
      },
      "./tools": {
        "@app/source": "./src/tools/index.ts",
        "types": "./dist/tools/index.d.ts",
        "default": "./dist/tools/index.js"
      },
      "./react": {
        "@app/source": "./src/react/index.ts",
        "types": "./dist/react/index.d.ts",
        "default": "./dist/react/index.js"
      },
      "./testing": {
        "@app/source": "./src/testing/index.ts",
        "types": "./dist/testing/index.d.ts",
        "default": "./dist/testing/index.js"
      }
    }
  }
  ```
  - Dev/test (`tsconfig.dev.json`, Vite/Vitest `resolve.conditions`, `tsx`/Node 22 `--conditions=@app/source`): resolves straight to `.ts` — **zero watch daemons, instant HMR, zero stale `dist/`**, while *still* strictly enforcing `exports` boundaries.
  - CI & production packaging: runs `tsc -b` (TypeScript Project References with `composite: true`, omitting `@app/source`) to validate clean `.d.ts` boundaries, enforce acyclic package graphs, and emit `dist/` incrementally. (Add Turborepo or Wireit later only if build/test times actually warrant remote/local task caching.)

#### 2. `npm workspaces` Hoisting Allows Phantom Cross-Slice Imports
Unlike `pnpm`, **npm hoists all workspace packages into root `node_modules/@app/*`**. That means `@app/tasks` *can* still import `@app/library` without declaring it in `features/tasks/package.json` unless you plug the hole.
- **Mitigation:**
  - **Best fix:** Migrate the workspace manager from `npm` to **`pnpm`**. Its strict non-hoisted `node_modules` makes undeclared cross-slice imports physically unresolvable at both compile time and runtime, and its `workspace:*` protocol + lockfile auto-merge behavior is much friendlier to monorepos and parallel agents.
  - **If staying on `npm`:** Enforce declared dependencies via **TypeScript Project References** (`tsc -b` only sees packages in `references`) **plus** `eslint-plugin-import` (`no-extraneous-dependencies`) or a 20-line CI graph check asserting every `@app/*` import is declared in the package's `package.json` and no `features/*` package declares another `features/*` package.

#### 3. Packages Do NOT Enforce Internal Hexagonal Layers
Putting a slice in its own package stops *slice-to-slice* leaks, **not** `src/core/` importing `src/adapters/` or `node:sqlite`, or `src/react/` importing `src/adapters/` or concrete IPC singletons.
- **Mitigation — Macro Boundaries via Packages, Micro Boundaries via Uniform Rules:**
  Keep a **small, slice-agnostic `dependency-cruiser` + ESLint config at the repo root** enforcing ~6–8 invariant rules identically across every `features/*` package:
  - `src/core/**` cannot import `src/adapters/**`, `src/react/**`, `src/tools/**`, `react`, `electron`, or `node:*` I/O modules.
  - `src/react/**` cannot import `src/adapters/**`, `node:*`, or `electron`.
  - `src/tools/**` depends only on `src/core/**` (ports), never `src/adapters/**` or `src/react/**`.
  - Production `src/**` cannot import `*/testing` or `src/testing/**`.
  - No intra-package circular imports.
  - Renderer code in `apps/*` can only import `@app/*/react` and `@app/*/core` (never `./adapters` or `./tools`).
  Notice that unlike Option A, you **never edit these rules when adding a new slice** — they apply uniformly to every package in `features/*`.

#### 4. Parallel AI Agent Contention on `package-lock.json` and the Composition Root
Two hot files will cause merge conflicts when several agents run in parallel: the root lockfile and a monolithic composition root (`apps/desktop/src/main/index.ts` or `root.ts`).
- **Mitigation:**
  - **Lockfile:** Declare shared runtime libraries (`react`, `zod`, etc.) as `peerDependencies` in feature packages and manage versions centrally (e.g., `pnpm` catalogs or `syncpack` + root devDependencies) so routine feature edits rarely touch `package.json` or the lockfile.
  - **Modular Composition Root:** Never put all wiring in one giant file. Give each slice a tiny, dedicated registration module inside the app (`apps/desktop/src/composition/slices/<feature>.ts`) returning a uniform `AppFeatureModule` descriptor (routes, nav entries, RPC handlers, agent tools, startup/shutdown hooks). Keep cross-slice glue in separate named bridge files (`apps/desktop/src/composition/bridges/tasks-to-notifications.ts`), and keep `composition/manifest.ts` to a trivial 1-line-per-slice list. Parallel agents working on `tasks` and `chat` then touch disjoint files end-to-end.

#### 5. Config Drift & Package Proliferation
Too many tiny packages or drifting per-package `tsconfig.json`/`package.json` files degrade maintainability.
- **Mitigation:**
  - Keep slices at **coarse bounded-context granularity** (~8–15 feature slices, never per-view or per-dialog).
  - Centralize config: root `tsconfig.base.json`, single root Vitest config using `projects: ['packages/*', 'features/*', 'apps/*']`, a tiny **slice scaffolder script**, and an automated **workspace conformance test** in CI verifying every `features/*` package has the exact required `exports` shape, scripts, `tsconfig`, zero `electron` dep, and zero feature-to-feature deps. AI agents adhere to mechanical conformance tests far better than prose docs.

---

### What I Would Do Differently From Both Options

Both Option A and Option B as stated have a few design rough edges worth refining before you start moving files:

1. **Resolve the "one public entry" vs. multi-runtime contradiction explicitly.**
   In an Electron + Browser + React app, literally having **one barrel (`index.ts`) per slice is an anti-pattern** — it risks pulling `node:sqlite` into renderer bundles and `react` into headless Node tests. Reframe the rule as **"one canonical public entry per runtime/architectural role"** via `package.json` `exports`:
   - `./contracts` (optional split if `./core` grows heavy) or `./core` — pure domain types, schemas, use-cases, and port interfaces (**zero I/O, zero Node built-ins, zero React**).
   - `./adapters` — Node/SQLite/FS/HTTP adapters (Node-only).
   - `./tools` — AI agent tools/commands coded strictly against `./core` ports (so tools are unit-tested with in-memory doubles).
   - `./react` — UI views + typed hook-injection boundary (React-only).
   - `./testing` — in-memory fakes, fixtures, and **port contract test suites**.

2. **Put reusable Port Contract Test Suites in `./testing` (prevent fake/adapter drift).**
   When AI agents edit SQLite adapters and in-memory doubles independently, test doubles silently drift from real SQLite behavior (especially edge cases like ordering, transactions, uniqueness, or SQLite NULL/text semantics). Have each slice's `./testing` export a `run<Port>ContractTests(factory)` suite and run that **exact same suite** against both `InMemory<Port>` and `Sqlite<Port>`.

3. **Separate the workspace into two explicit tiers — `packages/*` vs. `features/*` — and absorb overlapping packages.**
   Don't leave the 13 existing packages in an ambiguous middle ground:
   - **`packages/*` (horizontal platform & engine libraries):** `kernel` (shared tiny port contracts: `Clock`, `Logger`, `Result`, `ToolDefinition`, `Contribution` types), `ui` (design system), `pdf`, `sheets`, `editor`, `scheduler`, `notifications`. Rules: acyclic DAG; **never** import `features/*` or `apps/*`.
   - **`features/*` (vertical feature slices):** `tasks`, `library`, `chat`, `documents`, `messaging`, `secrets`, `extensions`, `admin`. Absorb existing `tasks` and `library` packages into `features/tasks` and `features/library`. Rules: may depend on `packages/*`; **never** depend on another `features/*` package or `apps/*`.
   - **`apps/*` (shells & composition roots):** `apps/desktop` (Electron shell + browser-mode Node server + transport wiring + composition root), plus future sister apps.

4. **Make slices transport-agnostic (keep Electron IPC *and* HTTP out of feature slices).**
   Because you support both Electron IPC and a browser-mode local Node server hosting the same services, **do not put `ipcMain.handle(...)` inside feature slices**. Instead, have each slice's `./core` (or `./rpc`) define typed, schema-validated command/query procedures (bound to its ports), and have `apps/desktop` mount those same procedures onto **two thin transport adapters**: Electron IPC in desktop mode and HTTP/WebSocket in browser mode. That cuts duplicated handler code in half, keeps slices 100% Electron-free, and gives desktop and browser modes parity by construction.

5. **Use a Slice-Local Provider/Port Context for "hooks injected into views."**
   Pure prop-drilling of 10 hooks down 4 levels of React components quickly becomes noisy for both humans and AI agents. In `@app/<feature>/react`:
   - Keep leaf/presentational components purely prop-driven.
   - Expose a slice-local `<TasksHooksProvider value={hooks}>` + internal `useTasksHooks()` accessor (typed against a pure hook-port interface) for page/feature views.
   - The app composition root supplies real IPC/HTTP-backed hooks; React tests inject in-memory-backed hooks with one wrapper.

6. **Prevent `admin` and `extensions` from becoming "god slices."**
   Slices like `admin` (diagnostics, settings, DB stats) and `extensions` (plugin registration across features) naturally tempt agents to import every other slice. Avoid this via **inversion of control**: define narrow contribution interfaces in `packages/kernel` (e.g., `SettingsSection`, `HealthCheck`, `ExtensionPoint`, `CommandContribution`). Individual feature slices optionally export contributions, and the composition root collects and hands them to `@app/admin` and `@app/extensions` — keeping the zero slice-to-slice import invariant intact.

---

### Target Repo Shape (Summary)

```text
packages/                       # Horizontal, reusable engines & primitives (acyclic DAG)
  kernel/                       # Result, Clock, Logger, Tool/RPC/Contribution contracts
  ui/                           # Shared React design-system primitives
  editor/ pdf/ sheets/ scheduler/ notifications/

features/                       # Vertical bounded contexts (ZERO feature-to-feature deps, ZERO electron)
  tasks/                        # @app/tasks (absorbs existing tasks package)
    package.json                # exports: ./core, ./adapters, ./tools, ./react, ./testing
    tsconfig.json               # extends root base; explicit project references
    src/
      core/                     # domain, use-cases, ports, schemas (0 I/O, 0 React, 0 Node)
      adapters/                 # node:sqlite & external I/O implementations
      tools/                    # AI agent tools/commands depending only on ./core ports
      react/                    # pure views + slice-local injected hooks provider
      testing/                  # in-memory doubles + port contract test suites
  library/ chat/ documents/ messaging/ secrets/ extensions/ admin/

apps/
  desktop/                      # Shell, transport adapters (Electron IPC + Browser HTTP/WS), routing
    src/
      electron/                 # BrowserWindow, preload, IPC transport adapter
      server/                   # Browser-mode local Node server HTTP/WS transport adapter
      composition/
        slices/<feature>.ts     # 1 small wiring file per feature (avoids agent merge conflicts)
        bridges/<a-to-b>.ts     # explicit cross-slice orchestration/event glue
        manifest.ts             # declarative list of enabled slice modules
      renderer/                 # App shell, layout, router mounting @app/*/react with injected hooks
```

**Bottom line:** Go with **Option B**, upgrade it with **two-tier `packages/` vs. `features/` separation**, **live-source `exports` conditions + `tsc -b`**, **transport-agnostic procedures**, **contract test suites in `./testing`**, a **modular per-slice composition root**, and a **small uniform root `dependency-cruiser`/ESLint ruleset** for internal hexagonal layers (and strongly consider switching from `npm` to `pnpm` for airtight phantom-dependency prevention).
