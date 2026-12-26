# Assistant command backlog

## Task list, tracker import, and reviews

- Already on main. `features/tasks/src/tools/records.ts:21` exposes the title and notes query, pagination, and the pre-pagination total. The existing coverage in `development/tool-coverage/behavior-b.test.mjs:220` exercises text search and checks totals throughout the task scenarios.
- Already on main. `features/tasks/src/core/runner.ts:107` directs stale reviews to `taskRun.refresh`. The command also directs callers with an obsolete approval ID to `task.get` in `features/tasks/src/tools/runner.ts:190`.
- Already on main. `features/tasks/src/react/board/TrackerImport.tsx:52` accepts CSV files in the picker, and `features/tasks/src/tools/references.ts:77` accepts inline CSV. The Library tracker adapter required a text MIME type before it could recognize the extension. It now accepts a CSV filename with common alternate MIME types and normalizes MIME parameters before classification. It still requires Library access, bounded UTF-8 input, and an import preview.
- Design decision for Action Items. `features/tasks/src/adapters/action-items/source.ts:39` consults explicit grants and the current source scope for a Doc reference. Decide whether creating a Doc should grant the creating chat access on subsequent turns or whether to require selection or sharing. A chat-scoped grant should be tied to the stored Doc ID and owning chat and should not carry across chats.
