# Refactor sweep fixes — 2026-12-07

Started from `origin/codex/refactor` at `f4af49cb`. Read all six sweep reports. No Jini code or versions, frozen source, guard rules or allowances changed. No test suites, evals or journeys were run.

## Findings in the job

| # | Disposition |
|---|---|
| 1 | Confirmed. PDF, DOCX and XLSX parsing ran in the host after the reader switch. Library now sends the bytes of one already-authorized item to an Electron utility process or a Node IPC child in browser mode. Both use an empty environment, a 96 MiB V8 old-space cap and a 12-second kill deadline. The host allows two parsers at once, and Folders limits each search batch to two reads. |
| 2 | Confirmed. A reader refusal or MIME mismatch now returns an empty excerpt and a reason. `library.get` retains its metadata and `library.text` includes name, MIME, size and tags. The text viewer shows the reason and retains its download action. Actual blob I/O errors still reach the host error boundary. |
| 3 | Confirmed. The worker supervisor rejects only interrupted in-flight calls, queues new calls until the next worker starts, and restarts at 250 ms with exponential backoff capped at four seconds. It does not replay calls whose outcome is unknown. Stopping the app still drains notifications first and cancels further respawns. |
| 4 | Confirmed. The existing 0004 checksum stays valid. If a downgrade recreates the legacy table after 0004, startup merges those rows in one transaction with conflicts ignored, then empties the table. Leaving the empty schema in place makes another downgrade safe and avoids new unledgered DDL. |
| 5 | Confirmed. Both copy paths join to the event table, so an orphan cannot insert a null event or prevent startup. Skipped orphans are not sent. |
| 6 | Confirmed. Once navigation is sent, a late, missing or mismatched renderer confirmation returns success with an unconfirmed selection and a warning. Unknown destinations and pre-dispatch cancellation still fail normally. |
| 7 | Confirmed the first-type assumption. An already indexed quick note could also pass the old broad Doc lookup, so there was not a universal failure for all note IDs. Item-only resolution now tries the published types, identifies a quick note as a note, and returns valid entity types when none match. An absent Office record is a lookup miss, not an exception. |
| 8 | Confirmed. A PDF page cursor is distinguished from character truncation. Action Items tells the user to choose no more than ten pages and to save a smaller Library PDF or ask the assistant for `pdf.split`. |
| 9 | Confirmed for matching names. On Jini 0.7.8, `credentials.pdf` and `server.key.pdf` themselves do **not** match the built-in patterns. A synthetic `id_rsa-synthetic.pdf` does. The real filename is still screened and the refusal preserves metadata. |
| 10 | Confirmed. An errno from an individual skill entry or PATH candidate no longer aborts the listing/probe. A self-referencing symlink was skipped and a binary later in PATH was found. Protected-path checks remain unchanged. |

## Unverified suspicions reviewed

- **Slides.** Electron 43.8.13 returned `ERR_INVALID_URL` for a data navigation longer than 2 MiB. Large generated slides now load a small data document and receive their HTML through the compositor's DevTools protocol. Sandbox, permissions and the data/about-only request policy remain in place. The pending paint wait now cleans up on destruction. The per-operation window count is real, but no baseline establishes a user-visible long-deck slowdown. No window-pool change.
- **Retired FFmpeg plugin.** Snapshot/restore still preserves the intentionally inert legacy install row and strips bundled executables on restore. Inventory and command lookup continue to exclude it. A legacy Trash entry could previously say it was restored while remaining invisible. Trash now explains that it cannot be restored and can be permanently removed.
- **Navigation edges.** The Folders route uses the published query keys and the relevant route mount does not normalize them away. No automatic rewrite was identified. The renderer's selected slide publishes the deck as its parent, which is now used to confirm deck navigation. Files already publish the active viewer key. Redaction stays on in `readLivePage`; valid local IDs are UUIDs or typed file keys and the Google event lookup supplies the canonical ID. Even a redaction refusal after dispatch is now an observation warning. Active-context age now follows the last workspace-position change rather than always using the start of the chat run.
- **Extensions and admin.** Per-plugin catalog *seeding* already has a per-item catch and report. Plugin *search* could fail globally if one valid JSON manifest was a non-object or an optional metadata path failed with an errno. Those two cases now fall back to missing metadata. The global bundled indexes still validate strictly. Activity parsing can see an aborted Node request, but that connection is closing and request cancellation prevents dispatch. No other current source of non-parse, non-TypeError failures was found on that path.
- **OAuth and command surfaces.** The only bundled extra authorization parameters are Gmail's `access_type` and `prompt`. A reserved parameter would correctly be rejected by Jini and is not used today. The desktop's external MCP binder supplies the Vault credentials port. Phone and background runs intentionally omit interactive credential entry. The Codex, agy and Fast API tool users share the registry envelopes, whose surface maps plain Errors to `ToolInputError` without losing their message. Renderer Office uses a separate user command. Sheets no longer has the old local 460-character cap, but its transport still projects errors through the shared boundary. No additional wrapping was needed.
- **Browser eval approvals.** The frame scan already tolerates detach and destroyed-context errors. Reading an iframe element evaluates in its parent context even when the child is cross-origin. No failing production path or other expected error was identified. A different automation error should fail the eval before a mismatched card can be acted on. No eval was run.
- **Notification storage.** Startup delivery recovery runs before the asynchronously queued pump performs its first claim. Replies use structured-cloneable values in normal operation. A non-cloneable error or result now gets a cloneable fallback. The synchronous writer wait was real. The app database now enables WAL and caps main-connection contention at 250 ms, while the worker can wait without blocking the UI. The available transaction adapters expose transaction state. Notification 0002/0003 checksums still depend on the exact Jini-generated SQL, so a later Jini upgrade must preserve those step definitions. No 0.7.8 migration checksum problem was found. Retry from failed/denied does not consult `unresolved_attempt`, which only gates uncertain deliveries.

## Verification

- `DIFM_GUARD_BASE=bc7baabc pnpm run guards:prepare` passed. No baseline diff. The branch allowances stayed at 611 general findings, 255 error-use findings, 14 specific-copy findings, 73 reporter-copy findings, and 114 storage schema findings. The current storage scan also reports 55 store sites and zero raw transactions or statements.
- Both `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed before and after rebasing the sweep fixes.
- Disposable browser mode on `http://localhost:5289/` and a separate temporary data directory. Through the real browser-host upload and renderer RPC transport, synthetic PDF, DOCX and XLSX files returned their expected text. The refused PDF retained its name, MIME, bytes and tags with no excerpt and the Jini reason. A test notification reached the loopback tab WebSocket and was acknowledged. This exercised the browser host and command transport, not the visual UI.
- The agent navigation command was exercised with an agent caller and injected page replies. A bare quick-note ID resolved to Docs; missing or late observation each returned success plus a warning. An unknown ID listed the two entity types and did not navigate. This was not a live model turn.
- A disposable worker was terminated between real SQLite calls. The next call used a new thread after one health incident. A second connection holding a write transaction produced a measured 251 ms host wait. A synthetic first upgrade and repeat re-upgrade preserved both valid deliveries and no orphans or duplicates.
- Electron Builder produced a Linux x64 `app.asar`. The packaged outbox worker responded, restarted, and responded again while resolving its real packaged DIFM and Jini modules. The packaged Library utility child also returned a PDF excerpt. Under Xvfb, the slide adapter successfully exported a 960 × 540 PNG and a PDF with a 1,558,567-byte embedded image. The PNG and PDF each contained about 1.56 MB of output.

### Still to do on the owner's Mac

Cloud egress returned 403 for the Playwright Chromium download. The browser-host and command checks above do not substitute for these two checks:

- [ ] **Chromium hand-check.** Use Playwright's bundled Chromium with a disposable profile. Open a PDF, DOCX, XLSX and refused PDF from Library. Check that the notification bell receives a test notification. On a packaged Mac build, also check the desktop banner.
- [ ] **Live AI note-opening check.** With a signed-in AI engine, ask the assistant to open a quick note by its bare ID. Verify the correct note opens and the assistant accurately reports whether the selection was confirmed.

Use these prompts in the app:

1. “Use `navigation.open` with page `office-docs` and item `<quick-note-id>`. Open that note by ID and tell me whether you confirmed the selection.”
2. “Use `library.get` on `LIB:<refused-file-id>`. Tell me its name, size and tags, and why no excerpt is available.”
3. “Send one test notification titled ‘Sweep delivery’ using `notification.test`.”
4. “Extract action items from `LIB:<12-page-pdf-id>`. If the Library reader refuses to process all pages, tell me what to do next.”

### Request for Jini

Keep the sensitive-name deny list on by default. If Jini adds an explicit verified-attachment policy for a host-owned Library item, make it opt-in and scoped to the existing authorization check. Independently, please keep the published SQL for existing migration helpers stable and expose a structured refusal category for encrypted, oversize, format-mismatched and policy-denied files.
