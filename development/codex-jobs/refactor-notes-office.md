# R2 — Notes and Office session

- Depends on R1c and the Library–Media package pilot. Agree the Office–Documents port/slot before either cutover.
- Create `features/notes-office` (`@difm/notes-office`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports.
- Own `main/{notes,notes-wiring.ts}`, existing Office Session and `renderer/pages/{notes,office}` excluding R1a shared code. Absorb `packages/notes` domain and storage into the feature and repoint its callers. Keep reusable editor/Tiptap engine and styles in `packages/editor`, moving only Notes/Office-specific integration.
- Bind typed Zod procedures in app `main/composition/slices/notes-office.ts` for IPC and HTTP. Use app `bridges/` for Office sheet opening/rendering and Library/Chat references. Use composition slots and contributions instead of sibling renderer imports.
- Preserve graphs/backlinks, file associations, tabs, editor/selection context, Office open/file routes and import/export commands. Carry own CSS/catalog and keep native copy ordering from R1a.
- Coordinate the duplicate Word worker follow-up with the integrator. Keep both compiled `.cjs` paths and launch semantics in the move unless dedup is separately reviewed for both hosts. No schema change or frozen-path edits.
- Move commands/context into `./tools` and inject hooks as props, never a hooks Provider. Export note/editor doubles and `run<Port>ContractTests(factory)` in `./testing` for memory and SQLite where persisted.
- Done when Notes/Office navigation and edits plus Library/Chat references work unchanged. Record worker follow-up and non-growing baseline transfers.
- Mac: only `node --check` on applicable touched files. Report Cloud emission and owner UI/chat and Word scenarios in `development/`. Do not push.
- **One registry (Tovu review, playbook §3b):** a feature's "procedures" ARE its `./tools` command catalog, zod-checked. Do not build a second procedure registry. The app's one dispatcher mounts that catalog on IPC, browser HTTP and MCP, so the UI and the AI share the same actions. Only non-command channels (streams, events) are mounted as narrow transport ports.
