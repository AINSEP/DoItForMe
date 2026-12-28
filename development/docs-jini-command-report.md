# Document command migration assessment

Jini 931 is released. This branch is on published `@jini-ai/*` 0.7.61, with no packed tarball in any manifest or the lockfile. The `readFormatting` and `createDocCommands().undo` bindings now come from the published package.

| Command | State against published 0.7.61 |
| --- | --- |
| `doc.read` | Uses the published `readFormatting` for opt-in formatting and picture descriptions. JINI GAP: `createDocCommands().read` still returns text without checklist marks and without a length limit (60,000 characters came back in full), so the app keeps its text projection. |
| `doc.replace_section` | The earlier gap is closed: the published patcher keeps one table when the rewrite omits it, repeats it or changes it, and the app already patches through it. The app keeps its own edit path. JINI GAP: `createDocCommands().edit` takes no host patch function, and the app joins split formatting runs after `doc.format` so that live drafts save as Markdown correctly. JINI GAP: a rewrite cannot remove a table. |
| `doc.insert_image` | The URL length and placement gap is closed in 0.7.61. The app keeps its command: the published `registerDocImageCommand` is a tool registration with a `source` argument, while the app command takes `url` and records its own undo, and `createDocCommands().insertImage` shares the edit path gap above. |
| `doc.undo` | Bound `createDocCommands().undo` to the app's editor, live request and ownership ports. |
| `doc.save`, `doc.export` | Kept main's command paths, which hold the persisted suggestion and user-only rules. |

Approval cards and command risk levels are unchanged by this branch.

Jini check: `@jini-ai/office/docs` `readFormatting`, `createDocCommands().undo` and `patchDocument`.
