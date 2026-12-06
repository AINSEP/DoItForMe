# R2 — Notes and Office session

- Depends on Waves 0–1. Cut over after agreeing the Notes/Office–Documents contract and keeping Library/Chat consumers stable.
- Own `main/{notes,notes-wiring.ts}`, the existing `features/office-session` and `renderer/pages/{notes,office}`, excluding R1a shared code.
- Keep `packages/notes` and the editor package as existing boundaries. Do not replace Tiptap or pull in Docs/Sheets implementation.
- Keep Notes and Office in one UI ownership group. The Office sheet surface consumes a Documents port/slot, not a sibling renderer import.
- Preserve note graph/backlinks, file associations, Office open/file routes, tabs, active editor/selection and doc import/export tool verbs.
- Coordinate duplicate .doc worker cleanup with `web-host/{word-process.ts,word-worker.cts}` through the integrator.
- If consolidating the worker, confirm both compiled .cjs paths and launch semantics. Otherwise keep both and hand off to the published reader migration.
- Move own catalog/styles and preserve native copy owned by R1a. Add injected view hooks and an honest in-memory note/editor port.
- Done when Notes and Office read/write/navigation and library/chat references work through bound ports with no storage or schema migration.
- Mac verification is path and contract review, only `node --check` where applicable. Cloud verifies both emissions, and the owner verifies Notes, .doc and Office via UI/chat.
- Write the job report with worker follow-up, pending checks and baseline changes. Do not push.
