# Inline chat approvals and browser links

DIFM’s main Chat and dock now use Jini’s `toolApprovalConfirmation`, daemon human-confirm exchange and `McpUiSurfaceCard`. The card shows operator copy and a structured Details disclosure. The registry keeps the original arguments and rechecks target revisions and grants before execution. The card submits the exchange ID and a decision. The trusted renderer supplies the conversation context, and the server validates it before redeeming the exchange. Renderer-originated commands retain their existing approval policy.

The transcript stores the decision or the unavailable outcome. A live request remains attached to its chat when the renderer moves or reconnects. A small notice links directly to the waiting card when that chat is hidden. The command registry exposes the same navigation through `chat.openPendingApproval`. The owner can still grant saved sign-in permission once or for the site. The card holds no password.

The only dependency added was published `@jini-ai/desktop-host@0.7.4`, matching the other Jini packages. Electron uses that package’s navigation policies in `apps/desktop/src/main/window.ts`. A validated browser link reaches the `shell.openExternal` port in `main/index.ts`. The log records only the origin. Browser links use `noopener noreferrer`. MCP-UI runs in an isolated sandbox document with a script policy scoped to the frame. The application retains its stricter script policy.

## Verification

`npm ci` and `npm run build --workspace @difm/sortable-nav` exited 0. The final `npm run gates` exited 0 after lint and typing fixes. Parity classified 570 routes and IPC actions with zero errors. Translations, lint, type checking and builds passed. Vite reported a non-blocking chunk-size warning.

The browser host ran on `http://localhost:5271` with a throwaway profile and a fake Codex CLI. Its scoped MCP bridge executed the fixture commands. Browser transport checks used the same authenticated AG-UI and command endpoints as the renderer.

| Check | Result | Evidence |
| --- | --- | --- |
| Long `schedule.create` request | Pass, host | The recurring schedule with a roughly 2,000-character prompt streamed a Jini card. Approval created the paused fixture schedule. The outcome reloaded from history. |
| Generic command | Pass, host | `plugin.enable` streamed a card. Decline stopped the command and reloaded as declined. |
| External MCP and action-mode approval | Pass, host | The fixture produced registry, action-mode and protected MCP cards in sequence. Declining the protected call prevented dispatch to the fixture MCP server. |
| Reattach, pending state and wrong-chat rejection | Pass, host | Pending lookup identified the correct conversation and card. Reattaching replayed the same URI. Answering with another conversation ID and reusing an answered exchange both failed. |
| Stale request | Pass, host | Stopping the run left a persisted unavailable result. An attempt to answer the old exchange failed. A short-deadline check also expired without approval. |
| Spanish copy and redaction | Pass, generated card | The title, Details disclosure, action, decline and unavailable outcome were Spanish. The structured disclosure preserved a long fixture prompt and withheld the synthetic password. |
| Isolated MCP-UI document | Pass, HTTP | The iframe route returned 200 with an exact `localhost:5271` ancestor policy. Loading the app document through `127.0.0.1:5271` still returned 403. |
| Main Chat and dock, details disclosure, page switches, waiting notice, and reload | Blocked in Chromium | The bundled Chromium executable aborted before opening a page. Its bundled headless shell also exited before navigation. |
| HTTP(S) browser and desktop handoff | Pass at the call boundary | Browser helpers called the new-tab port with `noopener,noreferrer`. Plugin page and widget forwarding retained the script hash and rejected an inactive or mismatched frame. Electron’s window policy logged four origin-only handoffs for separate HTTP and HTTPS calls in file and development modes, rejected file popups and kept hash routes in-app. |
| Live tabs from an assistant link, MCP-UI card and plugin page | Blocked in Chromium | No browser tab or packaged Electron window opened for an end-to-end click. |
| 1024 × 700 and 1440 × 900, light and dark | Blocked in Chromium | No screenshots were captured. |

The full Playwright Chromium executable exited with SIGABRT. The bundled headless shell exited with SIGTRAP after failing to register macOS power notifications. Launch Services also rejected the bundled app. These failures occurred before navigation to DIFM. Browser hosts 84775 and 88678 were stopped, and port 5271 was free at the end. No automated test suite or eval ran. The sandbox rejected writes to the linked worktree index, so the local commit used a temporary Git index.

## Prompts retained outside DIFM chat

| Prompt | Reason |
| --- | --- |
| Workspace command queue, including meeting review | It serves background commands without an interactive chat and explicit renderer-owned consent, such as uploading a recording for transcription. The old schedule-specific modal was removed. |
| External MCP native prompt | A caller without an active desktop run can still require human review. Background runs with a daemon ID use the existing workspace queue when no chat can answer. |
| Share Chrome tab | The Chrome toolbar initiates this request through its native companion. There is no originating chat or tool call. |
| Install optional browser or computer runtime | Installation starts through owner-only Action Mode settings. |
| Action-mode permission fallback | Non-chat callers use the existing consent path. Background scopes already refused by this path remain refused. |
| Clipboard share fallback | The separately connected desktop-control endpoint has no DIFM transcript. A clipboard request from a DIFM chat uses the inline card. |
| Website login fallback | The legacy prompt remains for a browser-capable caller without an inline exchange. DIFM chat sends the once and site-wide decisions through its card. |
| Paired phone approval and standalone AG-UI resume | These clients use their own approval transports. The desktop renderer no longer opens the AG-UI approval modal. |

## Jini follow-up

Jini 0.7.4’s `openMcpUiLink` handles HTTPS. DIFM validates HTTP through the same scheme and credential checks and opens it with the same isolated-tab features. The packaged desktop host adapts Jini’s sandbox proxy handshake for a file-origin renderer. Jini could expose HTTP opt-in and a file-origin proxy mode directly. Its nested structured-details controls still hardcode English labels such as “Show more” and “View raw”. The surrounding DIFM approval copy and top-level Details control are localized.
