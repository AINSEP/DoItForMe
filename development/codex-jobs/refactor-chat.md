# R2 — Chat and phone-run lifecycle

- Depends on R1c and the Library–Media package pilot. Confirm Chat seams before Messaging or Tasks integrates.
- Create `features/chat` (`@difm/chat`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports.
- Own `main/{chat-*.ts,desktop-agent-*.ts,desktop-inventory-cache*.ts,desktop-chat-main.ts,phone-*.ts,assistant-bridge.ts,surface-upgrades.ts,memory,memory-wiring.ts,workspace-tools.ts}`, the Memory page and chat-only renderer streams, hooks and views.
- Keep the memory kernel and existing First Call, Codex Startup and Meeting surfaces independent. Preserve published page, tab, selection, reference and sidebar context.
- Bind typed Zod procedures in app `main/composition/slices/chat.ts` for IPC and HTTP/streaming. Use only app `bridges/` for phone execution/history/review with Messaging and Tasks, and for Memory, Notes, Files, Meetings and Extensions providers.
- Preserve run IDs, event and terminal ordering, attach/detach/stop/reconnect, approval cards, turn-one tool visibility, redaction and conversation storage. Do not adopt durable-runs here.
- Keep chart/data/ShellChrome paths pinned by frozen canvas. Preserve catalogs and route variants. Pass applicable health/activity contributions to Admin through composition.
- Move commands and AI context to `./tools`. Inject hooks as props, never a hooks Provider. Export run/context doubles and shared `run<Port>ContractTests(factory)` suites in `./testing` for memory and SQLite where persisted.
- Done when both chat surfaces and phone flows see the same registry, grants, transport behavior and history. Record retained edges and non-growing baseline transfers.
- Mac: only `node --check` on applicable touched files. Report Cloud and owner streaming, cancel and approval scenarios in `development/`. Do not push.
- **One registry (Tovu review, playbook §3b):** a feature's "procedures" ARE its `./tools` command catalog, zod-checked. Do not build a second procedure registry. The app's one dispatcher mounts that catalog on IPC, browser HTTP and MCP, so the UI and the AI share the same actions. Only non-command channels (streams, events) are mounted as narrow transport ports.
