# Job: stop blocking Claude in Chrome; browser-control preference order (2026-12-08)

Owner (12-08, relayed by sanaa-studio-53): "Do It For Me should not be blocking Claude and Chrome."
Owner's order for browser control in every app:
1. AINSEP in Chrome (when connected).
2. Claude in Chrome, when AINSEP is unavailable and the engine is Claude.
3. The ChatGPT/Codex equivalent, when AINSEP is unavailable and the engine is Codex.

Base: `codex/refactor` after Wave 1B integration 2 (M5 moved engine policy to `features/chat/src/core/engine-policy.ts`).
Branch: `codex/rf-browser-control`. Push only there.

## Today's blocks to remove or make conditional (find them on the base; paths moved in M5)
- `chromeIntegration: false` and `mcp__claude-in-chrome__*` in `disallowedTools` in the chat engine policy and
  `apps/desktop/src/main/task-runner-host.ts`.
- `features/extensions/src/adapters/action-modes/store.ts` hard-codes `chromeIntegration = () => false`.
- `browserRunGuidance()` says "AINSEP catalog only, no fallback". Rewrite it to state the order above.
- `development/scripts/check-turn-one-tools.mts` asserts `chromeIntegration !== true`. Change it to assert the
  resolver's rule instead: at most ONE browser tool server is attached per turn, chosen by the order.
- `evals/run.mjs` eval isolation stays as is. Evals keep using the isolated eval browser; don't weaken it.

## Do
1. One resolver, `resolveBrowserControl({ ainsepConnected, engine, claudeInChromeAvailable, codexBrowserAvailable })`,
   in a core-safe place (contracts or features/chat core), returning `ainsep | claude-in-chrome | codex-browser | none`.
   Shape it so Jini's coming `resolveBrowserControl` (agent-runtime, by tovu-04) can replace it one-for-one. If
   `@jini-ai/agent-runtime` already exports it at the pinned version, use that instead and don't write a local one.
2. Run options and guidance derive from the resolver: attach Claude in Chrome (`chromeIntegration: true`, tools not
   disallowed) only when it resolves to `claude-in-chrome`. Never attach two browser servers in one turn.
3. Keep the Settings/action-mode toggle meaningful: the user can turn Claude in Chrome off, and the AI can do the
   same via a registry command (iron rule). Add a parity entry if a new command is needed.
4. Keep WebFetch/WebSearch, Read/Glob/Grep and Computer blocks unchanged. This job is only about browser control.

## Don't
Run tests, evals, journeys, Vitest or Playwright (gates + guards:fixtures only). Edit Jini, keychain/safeStorage,
port 5176. Don't raise guard ceilings.

## Report
`development/browser-control-order-report-2026-12-08.md`: before/after per engine and AINSEP state, files changed,
gates result, and what to swap when Jini's resolver lands.
