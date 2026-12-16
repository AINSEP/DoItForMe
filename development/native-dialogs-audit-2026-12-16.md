# Native OS dialogs audit · 2026-12-16

Item 20 of the Savant overnight fix list: every remaining `dialog.showMessageBox` call in the main process, decided as (a) no-chat fallback or (b) reachable while a chat can show an approval card.

| file:line | call | a or b | what changed |
|---|---|---|---|
| `apps/desktop/src/main/action-modes/wiring.ts:33` | runtime install confirm | a | No chat turn: reached from `action.settings`, and an agent install is refused in `authorizeSettings`. Exported and covered by a test. |
| `apps/desktop/src/main/action-modes/wiring.ts:45` | action-mode consent | a | The router asks `chatScope.approveInChat` first (`features/extensions/src/adapters/action-modes/router.ts:36`); native only when no card exists. Covered by a router test. |
| `apps/desktop/src/main/browser-tab/wiring.ts:104` (`approveShare`) | Chrome tab share | a | The Chrome companion handshake has no chat turn to attach a card to. Moved to `browser-tab/share-approval.ts` and covered by a test. |
| `apps/desktop/src/main/computer-use/native-controls.ts:116` | clipboard share | a | `ask` card first; native only without one. Moved to `computer-use/clipboard-approval.ts` and covered by a test. |
| `apps/desktop/src/main/external-mcp-confirmation.ts:15` | external MCP / plugin confirm | a | Chat `approve` first (`bindExternalConfirmation`); native only when it returns undefined. Covered by a test. |
| `apps/desktop/src/web-host/browser-ports.ts:35` | web-host dialog | a | Not an OS dialog: it forwards the question to the authenticated web tab and returns its answer. Covered by a test. |
| `apps/desktop/src/main/localized-dialog.ts:25` | localization wrapper | n/a | Wraps whichever dialog is passed in; it makes no routing decision. |
| `apps/desktop/src/main/composition/bridges/library-files.ts:15`, `apps/desktop/src/main/desktop-mcp-wiring.ts:16` | type declarations only | n/a | No call. The library dialogs there are file pickers, which stay native. |

No native file picker changed.

## Tests

Written, not run (owner rule for this run):

- `apps/desktop/src/main/action-modes/install-runtime.test.ts`
- `apps/desktop/src/main/browser-tab/share-approval.test.ts`
- `apps/desktop/src/main/computer-use/clipboard-approval.test.ts`
- `apps/desktop/src/main/external-mcp-confirmation.test.ts`
- `apps/desktop/src/web-host/browser-ports.test.ts`
- `features/extensions/src/adapters/action-modes/router.test.ts`
