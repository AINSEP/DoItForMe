# R2 — Views and Design, outside the freeze

- Depends on R1c and the Library–Media package pilot. Agree the Documents, Library, Tasks, Admin and Extensions bridge contracts before integration.
- Create `features/views-design` (`@difm/views-design`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports.
- Own eligible `main/{views,design}`, `renderer/pages/{design,playground,Playground.tsx,playground.css}` and `renderer/views` neighbors. Preserve all [13 frozen files](../refactor-plan-review-2026-12-06.md#corrected-slice-map) byte-for-byte and their relative entry points and CSS.
- If a move would break a frozen import, leave an acyclic app shim or defer the move. Record each pinned edge. Defer ScreenFrame and canvas engine/import changes to the verified Jini host migration.
- Bind typed Zod procedures in app `main/composition/slices/views-design.ts` for IPC and HTTP. Use app `bridges/` for record/task queries, Library image work, grants, embedded editors/slides/widgets and contributions consumed by Extensions and Admin.
- Keep ownership of `embedded-exports.ts`. Adopt an agreed Documents export port later, without duplicate vendor adapters. Preserve routes, layouts, grants, effect approvals, preview isolation and selection publication.
- Move eligible commands/context, views and catalogs. Inject hooks as props, never a hooks Provider. Export eligible port doubles and `run<Port>ContractTests(factory)` in `./testing` for memory and SQLite where persisted.
- Done when Views, Design and Playground preserve UI/AI behavior and every frozen path is unchanged. Record compatibility edges and baseline transfers.
- Mac: only `node --check` on applicable touched files. Report Cloud and owner open-canvas and UI/chat page-effects scenarios in `development/`. Do not push.
- **One registry (Tovu review, playbook §3b):** a feature's "procedures" ARE its `./tools` command catalog, zod-checked. Do not build a second procedure registry. The app's one dispatcher mounts that catalog on IPC, browser HTTP and MCP, so the UI and the AI share the same actions. Only non-command channels (streams, events) are mounted as narrow transport ports.
