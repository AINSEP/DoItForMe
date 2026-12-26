# Assistant command backlog

## Task list, tracker import, and reviews

- Already on main. `features/tasks/src/tools/records.ts:21` exposes the title and notes query, pagination, and the pre-pagination total. The existing coverage in `development/tool-coverage/behavior-b.test.mjs:220` exercises text search and checks totals throughout the task scenarios.
- Already on main. `features/tasks/src/core/runner.ts:107` directs stale reviews to `taskRun.refresh`. The command also directs callers with an obsolete approval ID to `task.get` in `features/tasks/src/tools/runner.ts:190`.
- Already on main. `features/tasks/src/react/board/TrackerImport.tsx:52` accepts CSV files in the picker, and `features/tasks/src/tools/references.ts:77` accepts inline CSV. The Library tracker adapter required a text MIME type before it could recognize the extension. It now accepts a CSV filename with common alternate MIME types and normalizes MIME parameters before classification. It still requires Library access, bounded UTF-8 input, and an import preview.
- Design decision for Action Items. `features/tasks/src/adapters/action-items/source.ts:39` consults explicit grants and the current source scope for a Doc reference. Decide whether creating a Doc should grant the creating chat access on subsequent turns or whether to require selection or sharing. A chat-scoped grant should be tied to the stored Doc ID and owning chat and should not carry across chats.

## Command inputs and Library scope

- Task, Doc, memory, schedule, view and plugin guidance now describes the accepted argument shape and where to obtain IDs. The existing date shorthand, default memory kind, Doc target modes, current-view lookup and schedule create/update commands already cover those cases.
- Plugin calls without tool arguments now accept omitted `arguments` while retaining tool-level validation and approval. The existing missing-account scenario now reaches the account check with that input.
- Library reads already authorize private items that the user opened, attached or granted to the chat. The spreadsheet edit and Library link paths now pass the turn's grant to their visibility checks. New spreadsheet copies inherit the same-chat output access rules. A private file with no current grant still requires an explicit share or a current-chat attachment before cross-tool access.
