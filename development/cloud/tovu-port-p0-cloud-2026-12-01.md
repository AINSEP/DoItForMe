# Tovu port must-haves | December 1, 2026

Branch `cloud/tovu-port-p0` · Base `9b63b76`

## Built

- `npm run parity` inventories the renderer navigation, aliases, registered IPC channel names and actions within multiplexed IPC contracts. The report labels each entry with its chat commands, an intentional exclusion, or a known gap. New unclassified entries, stale entries, and unknown command IDs fail the gate.
- Administration → Activity reads the local `tool_attempts` table in `app.db`. Registered commands start with outcome Unknown before dispatch. The row updates when the attempt settles. Interrupted attempts without a result retain Unknown. Native and browser UI attempts also appear in Tool gaps.
- Audit stores a keyed digest of redacted, sorted input. Digests can be compared within the same app process. They change across restarts as the in-memory digest key changes. Native calls with no observed reply retain an unknown outcome and duration.
- The app uses one redaction policy around Jini’s published `redactSecrets` for audit metadata, transport errors, application logs, and sent chat transcripts. Exact values known to the app are masked alongside recognized credential formats and fields. The app holds assistant text in memory until the reply settles so a credential split across streaming chunks is scrubbed as a whole. Cards can still appear during a reply.
- Port references were Tovu’s `development/scripts/check-route-tool-parity.ts` and `development/parity/route-tool-parity.json` and Jini’s published audit and redaction contracts.

## Unverified

`npm run gates` is the cloud verification command. The owner checks below are unverified in browser mode. The Activity table starts recording on this branch. Earlier Jini gap history is still available through the existing gap store. Earlier transcripts are scrubbed when loaded. Previously stored database rows, CLI session files, and prior diagnostic output can still contain historical values. Unsent composer drafts remain subject to the published composer’s local draft behavior. Free-form values that the app has never seen and that match no credential pattern depend on the sender identifying them as credentials.

## Owner browser-mode hand-check

Start with `npm run dev` and open the app in the browser using a disposable profile. Use a signed-in local agent with the app’s chat tools. Use only fake credentials and a test account or stub for any write action. This port adds no Activity modals.

### Activity

- [ ] Open **Administration → Activity** from the sidebar. Confirm **Attempts** starts selected and the empty state is legible. Open **Tool gaps**, return to **Attempts**, and reload the page directly at `#/activity`.
- [ ] From Chat or the assistant dock on Activity, ask the agent to call `list_task_types` and `list_tasks`. On **Refresh**, inspect **Time**, **Tool**, **Principal**, **Agent and run**, **Source**, **Risk**, **Approval**, **Outcome**, **Duration**, and **Input digest**. Confirm both commands appear with separate rows and the same run, and the digest shows no inputs.
- [ ] Apply each field individually, then in combination. **Tool** and **Principal** accept case-insensitive substrings. **Source** filters Chat command, Native tool, and Browser UI. **Risk** offers Read, Write, Destructive, Credential, and Unclassified. **Approval** offers Not required, Required, Pending, Approved, Declined, Expired, Abandoned, and Unknown. **Outcome** includes Completed, Partial failure, Failed, Denied, Invalid input, Unknown command, Timed out, Cancelled, and Unknown. Select **Any** for each menu and check a combination with zero matches.
- [ ] Check **Apply filters** by button and Enter. Check **Clear filters** returns every field to its default. Check **Refresh** keeps applied filters and returns to the newest page. With more than 50 matching rows, check **Older** and **Newer**, including disabled states at each end and keyboard access. Check the table at a narrow viewport and scroll horizontally to the complete digest column.
- [ ] Interrupt the app while a tool is awaiting a result, then restart. Confirm the earlier rows remain and the unfinished attempt says **Unknown**. Check an explicitly unknown reply from a disposable connector and confirm it shows **Unknown**.

### Command, approval, and gap paths

- [ ] Ask for an unregistered delegated command through a scoped agent. Check for **Unknown command**. Send valid tool name with invalid arguments and check **Invalid input**. Ask for a tool disallowed by the current run and check **Denied**.
- [ ] Ask to toggle an installed test plugin. In the existing confirmation modal, check the title, message, and argument detail. Click **Cancel** and check **Declined** and **Denied**. Repeat with **Confirm this request**, then inspect the new approval and outcome. Try Escape and the modal close control. Confirm they cannot approve a change. If the browser session closes during a modal, verify the row never records approval merely because the prompt appeared.
- [ ] Use a permitted native tool for a harmless read and, where available, a browser UI tool to click a local sample page. Check **Tool gaps** for both sources and filter each one. Check the entries show tool and run metadata without command lines, paths, or browser form contents. Confirm an ordinary registered chat command appears only in Attempts.
- [ ] Ask the scoped agent to call `tool_gaps_list`. Check that the reply shows recent gaps and avoids raw command lines, paths, and credentials.

### Redaction and chat

- [ ] On **Secrets**, click **Add secret**. Check **Label**, **Secret value**, the visibility toggle, **Save secret**, and **Cancel** using a disposable value. Check **Rotate**, **New secret value**, **Save new value**, and **Cancel**. Check **Delete**, the confirmation **Delete secret**, and **Cancel** once finished.
- [ ] In Chat, send a credential-shaped dummy value and a bare exact match to the saved dummy secret. Try **Send**, Enter, queueing a follow-up, **Stop**, **Send** or **Discard** on a held message, and **Retry** if offered. Check the bubble, queued/held text after submission, title, reopened thread, and Activity for the redaction marker. Rename the conversation with a dummy value and verify the history and title after reload.
- [ ] Request a plugin’s credential card if the enabled fixture provides one. Check the masked input, its visibility toggle if offered, **Save key**, dismissal, and expired state. Confirm the value exists only in the credential entry flow and the encrypted vault, and is absent from chat history and Activity.
- [ ] Use a fixture that returns a dummy credential in a tool error and emits another across multiple text chunks. Check the error notice, terminal reply, logs, and reloaded conversation. Confirm the complete secret stays masked and regular labels, text and card rendering still work.
- [ ] In an offline scratch copy of the disposable profile, inspect `app.db` → `tool_attempts` and the newly written chat/event entries in `chats.db`. Search for the dummy values and tool input. Confirm the audit holds only digests and safe metadata and the transcript holds redacted text.
