# Jini requests from the chat UI pass (2026-12-02)

DIFM uses `@jini-ai/*` 0.7.4. No Jini package was edited. The stray form under the composer was DIFM code, not a Jini bug (see `chat-ui-2026-12-02.md`). The requests below would let DIFM drop two workarounds.

## Per-message action slot in `ChatPane`

DIFM lets the user mark an assistant reply as successful so it can propose a reusable skill. `ChatPaneProps` has no slot next to each message's copy button. DIFM used to put a "Reply" picker of past turns plus a "Mark successful" button into `footer`, under the composer. That looked like a leaked debug form. It now shows a single thumbs-up icon for the latest successful reply in `composerSlots.footerLeadingAccessory`.

Please add an optional per-message action renderer, for example:

```ts
renderMessageActions?: (message: ChatMessage) => ReactNode; // placed beside CopyMessageButton
```

With it, DIFM could mark any earlier reply, not just the latest one.

## Codex fallback models

`AGENT_DEFS` for `codex` in `@jini-ai/agent-runtime` 0.7.4 lists `gpt-6.1-sol` in `fallbackModels` but not `gpt-6.2-sol`. When DIFM detects engines, it sends the fallback list before the live CLI catalog arrives. If the catalog probe fails, the fallback list is all the picker has. DIFM now adds both Sol models itself (`pinnedModels` in `apps/desktop/src/main/desktop-agent-inventory.ts`). Please add `gpt-6.2-sol` to the Codex fallback list so DIFM can drop that pin.
