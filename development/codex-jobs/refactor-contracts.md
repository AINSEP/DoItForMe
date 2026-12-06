# R1a — Shared contracts and cycle cleanup

- Depends on the R0b baseline and scanner ownership being available.
- Own route DTOs under `contracts/nav/` and pure shared dictionaries under `contracts/i18n/`.
- Split data from renderer navigation wiring. Include the transitive panel/route modules behind `renderer/nav/{panels,workspace-panels,nav-model,sidebar-layout}.ts`.
- Repoint `main/{local-services,localized-dialog}.ts`, `main/commands/{navigation,sidebar}.ts` and parity route imports.
- Move the File viewer and page-context pieces needed across `features/{files,first-call}` and `contracts/{bridge,workspace-context,agent-page-route}.ts` to pure contracts.
- Put page publication helpers and genuinely reusable UI under `renderer/shared/` without dragging in page-specific commands.
- Own shared extraction from `pages/notes/shared.ts` and `{components/ShellChrome,components/IconButton,components/WorkspaceDialog,pages/PageLayout}.tsx`.
- Split shared query/error/hash helpers to eliminate Tasks↔Task Runner and Tasks↔Notifications cycles. Keep an acyclic same-domain implementation when appropriate.
- Keep frozen canvas import paths working with narrow legacy entry shims. Do not edit or move any frozen file.
- Use existing contract channel constants and keep literal wire values, request types, nav ordering, aliases, and ES keys identical.
- Done when no main import reaches renderer code, affected type/runtime SCCs are reduced, and parity/i18n still cover the same surfaces.
- Mac verification is import and diff review plus only `node --check` where applicable. List follow-up Cloud gate and owner UI/chat scenarios in the job report. Do not push.
