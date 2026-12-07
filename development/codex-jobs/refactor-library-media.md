# R2 pilot — Library, files and media

- Depends on R1c. Land this pilot before dispatching the other Wave 2 package cutovers. Follow the [package setup](../refactor-package-setup-2026-12-06.md) and prove it from a clean install and isolated staged output.
- Create `features/library-media` (`@difm/library-media`, `kind: feature`). Its five exports are `.`, `./adapters`, `./tools`, `./react`, `./testing`, each with `@difm/source` first. No sibling or app imports.
- Own `main/{library,library-wiring.ts,ocr}` and the Library page. Absorb `packages/library`, repoint every caller including demo scripts, and retire the old workspace and exports. Existing Files remains a separate viewer/file-browser surface.
- Own the shared template with the integrator: root `tsconfig.base.json`, project references/asset build, npm workspaces/lockfile, Vite (including web middleware), tsx and electron-builder resolution, conformance gate and scaffolder.
- Bind typed Zod procedures in app `main/composition/slices/library-media.ts` and mount on IPC and HTTP. Split Sheets/PDF binding first. Wire Files, Notes, Tasks, Chat, Documents and Views through narrow `bridges/` and pass Admin trash/settings contributions through composition.
- Put storage, OCR and media I/O in adapters and host-only protocol code in the app. Keep sharp behind `ImageProcessor` and preserve typed capability absence, packaged Tesseract worker/data and native binaries.
- Preserve routes, grants, references, limits, blob/path handling, media navigation, delete/restore, row/viewer behavior and relative assets. Carry CSS/catalogs and frozen compatibility paths without editing the freeze.
- Move command/context coverage into `./tools` and use hooks as props, never a hooks Provider. Export memory doubles and `run<Port>ContractTests(factory)` from `./testing` for the memory and SQLite adapters.
- Done when both hosts and staged resolution preserve Library/Files UI and AI actions, pilot conformance is ready, and baseline moves do not increase debt. Coordinator owns shared registrations and lockfile.
- Mac: only `node --check` on applicable touched files. Report Cloud and owner staged-asset, OCR, attach and trash scenarios in `development/`. Do not push.
- **One registry (Tovu review, playbook §3b):** a feature's "procedures" ARE its `./tools` command catalog, zod-checked. Do not build a second procedure registry. The app's one dispatcher mounts that catalog on IPC, browser HTTP and MCP, so the UI and the AI share the same actions. Only non-command channels (streams, events) are mounted as narrow transport ports.
