# R1a — Shared contracts and cycle cleanup

- Depends on R0b. Create the private npm workspace `packages/contracts` (`@difm/contracts`), using the pure root export and `@difm/source`/declaration/JS layout in the [package setup](../refactor-package-setup-2026-12-06.md). Coordinate its manifest/lockfile and build entry with the integrator.
- Contracts have no Node, React, app or feature imports. Own the pure nav DTOs, native i18n data, channel/schema types and narrow procedure/contribution types needed by R1b and Wave 2.
- Extract pure data down the transitive chain behind `renderer/nav/{panels,workspace-panels,nav-model,sidebar-layout}.ts`. Repoint local services, native dialogs, navigation/sidebar commands and parity. Preserve hash routes, order, aliases and dictionary precedence.
- Move File viewer/page context from app Files, First Call, `bridge`, `workspace-context` and `agent-page-route` to pure contracts. Separate type-only edges from runtime cycles.
- Move shared Notes helpers and ShellChrome, IconButton, PageLayout and WorkspaceDialog into `renderer/shared/` as appropriate. Keep JSX, publication effects and page-specific commands out of contracts.
- Split shared query/error/hash helpers to break Tasks↔Task Runner and Tasks↔Notifications directory cycles. Keep same-domain consolidation acyclic.
- Keep frozen canvas files byte-identical and their legacy entry paths working. Keep literal wire values, request types, labels and translated keys stable, including the sandboxed preload literals.
- Done when main no longer reaches renderer code, affected boundary/SCC debt shrinks and parity/i18n surfaces are unchanged. No feature package extraction in R1a.
- Mac: only `node --check` on applicable touched files. Report pending Cloud gates and owner UI/chat scenarios in `development/`. Do not push.
- **One registry (Tovu review, playbook §3b):** a feature's "procedures" ARE its `./tools` command catalog, zod-checked. Do not build a second procedure registry. The app's one dispatcher mounts that catalog on IPC, browser HTTP and MCP, so the UI and the AI share the same actions. Only non-command channels (streams, events) are mounted as narrow transport ports.
