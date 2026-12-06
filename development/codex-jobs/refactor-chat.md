# R2 — Chat and phone-run lifecycle

- Depends on Waves 0–1 and approved Chat boundary slots. Pair integration with Messaging and Tasks in the stated order.
- Own `main/chat-*.ts`, `main/desktop-agent-*.ts`, `main/desktop-inventory-cache*.ts`, `main/desktop-chat-main.ts`, `main/phone-*.ts`, `assistant-bridge.ts` and `surface-upgrades.ts` under main.
- Also own `main/{memory,memory-wiring.ts,workspace-tools.ts}`, the Memory page and chat-only renderer/components, hooks, streaming and UI.
- Keep existing `features/{first-call,codex-startup,meeting}` independent. Preserve page, tab, selection, reference and dash/sidebar context publication.
- Provide phone history/review and scoped chat execution capabilities to Tasks and Messaging through composition, not direct slice imports.
- Bind memory/Notes/Files/Meetings and engine/plugin capabilities through ports. Do not redesign lifecycle or adopt durable-runs this wave.
- Preserve run IDs, events and terminal ordering, attach/detach/stop/reconnect, approval cards, startup tool visibility, redaction and conversation storage.
- Move only owned files and binder. Keep legacy entry paths pinned by frozen canvas for any shared chart, data-view or ShellChrome usage.
- Add injected view hooks and a useful run/context double without importing test code in production.
- Done when both chat surfaces and phone flow reach the same registry, transports, approval and history without sibling imports.
- Mac verification is source/contract/baseline review and only `node --check` where applicable. Owner verifies streaming, cancel and approval in main chat and side panel after Cloud gates.
- Record boundaries, pending host checks and any unmoved shared consumer in the job report. Do not push.
