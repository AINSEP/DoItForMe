# Assistant To-do import

The command previews by default. Import reads the source again and checks live To-dos immediately before creation. Matches use title, notes, due date and priority, with omitted priority equivalent to normal. Completing a task leaves that match intact. CSV row numbers count records including the header. Markdown uses line numbers and saves the ancestor path in notes. Tags appear among ignored headers.

## Verification

- Passed guards using the main commit as the trusted base, parity with zero classification errors, and tools:check.
- Passed package-scoped tsrs and changed-file Oxlint, the Jini diff check, changed-file guards and the web host build.
- Passed the new behavior test with a scripted CLI. It checked search ranking, preview without writes, a chat-linked Library CSV, quoted multiline notes, model limits, invalid rows, duplicate IDs and a pasted Markdown checklist.
- No live provider or native Mac session ran. Native attachment handoff and workspace selection in the packaged app remain unverified.
