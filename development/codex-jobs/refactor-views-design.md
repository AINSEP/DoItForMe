# R2 — Views and Design, outside the freeze

- Depends on Waves 0–1 and the Documents, Library, Tasks, Admin and Extensions bridge contracts.
- Own `main/{views,design}`, `renderer/pages/{design,playground}`, `Playground.tsx`, `playground.css`, plus the eligible files of `renderer/views`.
- Protect the exact 13 frozen files listed in the review. Keep their imports, their reachable non-frozen legacy entries and CSS behaving identically.
- If a moved dependency would break frozen imports, leave an acyclic compatibility entry or defer that dependency's move. Record each pinned edge.
- Keep `ScreenFrame.tsx` and canvas engine/import changes until the verified Jini host migration. Do not move or swap frozen canvas code.
- Own `main/views/embedded-exports.ts`. Consume an agreed Documents export port later rather than landing duplicate vendor adapters.
- Wire record/task queries, plugin contributions, grants, slides/widgets and Library image processing through named composition bridges.
- Preserve URLs, layouts, page grants, effect approvals, generated preview isolation, selection publication, and embedded editor behavior.
- Move eligible Tools/UI/catalog and inject hooks where allowed. Add memory doubles for eligible page and design ports.
- Done when Views/Design/Playground capabilities retain the same visible contract and every frozen path remains byte-identical.
- Mac verification is frozen-path/import/diff inspection and only `node --check` where applicable. Cloud/owner verify opening existing canvases and UI/chat page effects with disposable data.
- Report deferred compatibility edges and any Jini migration need. Do not push.
