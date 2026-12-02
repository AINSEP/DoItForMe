# DIFM cloud fixes · December 1, 2026

Branch `cloud/holes-fix` starts at `cloud/wave1-base` (`82d1668`). The scope comes from [Top ten remaining holes](real-tasks-2026-12-01.md#top-ten-remaining-holes) and the [Wave 1 integration hand-check](wave1-2026-12-01.md).

## Changes and verification limits

| Workflow | Change | Browser checks pending |
| --- | --- | --- |
| Turn lifecycle | Chat waits for the completed local model scan on startup and during rescan. The host records a recoverable run link at launch and commits the terminal assistant message before releasing its chat slot and disposing of staged DIFM images. It handles replayed endings, stream failures, stop, browser disconnect, and interrupted rows on restart. The host gives a completed-turn usage signal eight seconds for normal shutdown, gives Stop three seconds, and applies a ten-minute deadline for turns without a terminal signal. The installed CLI runtime owns its internal process and file cleanup. | Cold start and rescan for each installed CLI. Normal, failed, canceled, and interrupted runs. Recovery after a browser reload and a host restart. The exact timing of live CLI completion and disposal. |
| Cross-chat references | **Files → Choose chat references** selects existing Library files and Notes for one conversation. The selection is saved with the chat and supplied to subsequent turns. Unchecking an entry and saving removes its grant for future turns. Files use their existing Library IDs. The scoped source tools accept approved notes and support text and Word documents, PDFs, spreadsheets, and images through their existing readers or display paths. | Search, save, cancel, Escape, follow-ups, reload, removing grants, and isolation between chats. Try each supported file class and a deleted source. Selected images share the six-image limit with uploaded attachments. |
| Weekly review | The Action Items plugin's read-only weekly input now includes the current pending queue, with item and source links. Each row carries the pending-review state and nullable owner and due date. Plugin guidance directs the review to label missing values **Unresolved**. The review link focuses the proposal in Work → Action Items. | Confirm both unresolved values appear, approve and dismiss disposable proposals, and repeat the review to check queue membership. Verify source links and the saved review note. |
| External MCP | A successful connection check saves the last admitted tool descriptors and verification time. After restart, Integrations displays stale descriptors and existing grants. Calling a stale, already-granted read refreshes only that connection. The refreshed fingerprint and current grant must still match before the call. **Check connection** provides a manual refresh. Discovery strips configured transport credentials before persistence. | Streamable HTTP and stdio with disposable credentials, automatic refresh after restart, changed schemas and annotations, revoked grants, offline failures, and concurrent reads. Servers last checked before this change need one successful check to populate the catalog. |
| Web results | Web Search requires a canonicalized destination URL and an ISO observation timestamp on each result. It deduplicates normalized destinations, labels recognized aggregators, and exposes explicit expiry hints from snippets. A successful public fetch returns the observation time, final URL, and any same-origin HTML canonical URL. Research guidance calls for verifying individual listings and marking expired and unverified claims. | Live DuckDuckGo and Brave results, redirect and canonical URL behavior, direct listing checks, status labels, citation links, and table sorting. A search observation dates the snippet. Confirm expiry, posting date, and price on the specific source page. |

## Browser-mode owner hand-check

Start `npm run dev` with a disposable `DIFM_USER_DATA_DIR` and open the printed local URL in a fresh browser profile. Use an installed CLI with access to the DIFM tools and a second tab on the same local host. Keep the same disposable data directory when restarting the host. Use sample documents and fake credentials.

### Chat and reload

- [ ] Open **Chat** immediately after startup. Check the **Code agent**, **Model**, and **Reasoning** controls where the engine exposes them. Try the message field, **Send**, and Enter during discovery, then send once discovery finishes. Reopen the picker and use **Rescan PATH**. Check that the catalog and composer become available together.
- [ ] Enter a short prompt, press **Send**, and check that the answer lands once and releases the composer. Send a follow-up from the second tab after completion. Use **Show conversations** and **Hide conversations**, then select the same conversation and compare the transcript after reload.
- [ ] In the **Assistant** dock, open **Chats**, select the conversation, and use **Expand to Chat** and **Close assistant**. Send a turn from the dock. Confirm the same composer becomes ready after the reply.
- [ ] Use the upload control to attach a small sample file or image. Exercise the attachment chip's remove control, then attach it again. Force a disposable CLI failure. Check the error and composer, use the available **Retry** control, and confirm the original message and attachment are used.
- [ ] While a slow answer streams, enter a second message and queue it, then click **Stop**. Verify the held message's **Send** and **Discard** controls on separate runs. Wait for the terminal outcome and send another prompt. Repeat the stop while the first turn is still starting.
- [ ] Reload while text is streaming. Reopen the conversation, confirm it shows a terminal outcome and any saved partial reply, and send again. Repeat after a host restart, and compare with a reload after a completed reply with a rendered card.

### Chat reference picker

- [ ] Import an unshared image, text file, PDF, and CSV through **Library**. Create and save a note in **Notes**. Send a short first turn if needed to enable **New chat**, then start a different conversation.
- [ ] Open the composer's add menu and choose **Files → Choose chat references**. The dialog is **References for this chat**. Type in **Search files and notes**, clear it, and try a query with no matches. Check keyboard focus and tab order.
- [ ] Toggle a **Library file** and a **Note** checkbox. Change the search and confirm the checked items remain visible. Click **Cancel** and reopen to confirm the edit was discarded. Repeat with Escape. Select sample items again, then click **Save references**. The dialog closes. Reopen it to confirm the saved selection.
- [ ] Ask the assistant to read a chosen file and note using the scoped tools. Ask it to render the selected image, read a PDF page, and inspect the CSV. Follow up without pasting IDs. Reload and check the saved selection and a further follow-up. Try selecting twelve references and six images, then attempt one more of each.
- [ ] In a **New chat**, open the picker and confirm the original selections are absent. Ask for the unshared file by ID and for the note through the Action Items source reader without supplying its `NOTE:` reference in the prompt. Return to the original chat, uncheck a selection and **Save references**, then confirm a new read of that file is unavailable. Check that **Open Library** in the **Files** menu still opens Library.

### Weekly review

- [ ] In **Agent Plugins**, enable **Action Items**. Select a note containing one task with a named owner and due date and two with missing values. Ask the assistant to propose all three for review. Open **Work → Action Items** and check the **Owner**, **Due date**, and **Source** fields.
- [ ] Ask “What's on my plate this week? Include pending Action Items and identify unresolved owners and dates.” Check the date window and each proposal's status, owner, and due date. Open each review link and corresponding source link. Confirm the review link focuses the intended proposal.
- [ ] Use **Approve and create To-do** on one proposal and open **Open task**. Return and click **Dismiss** on a different proposal. Run the review again. Only the remaining pending proposal should appear in that section.
- [ ] Ask to save the weekly review. Open the returned note in **Notes** and check its title, date range, `weekly-review` tag, task links, and pending proposal/source links. Ask for a review after the queue is empty.

### Saved external MCP grants

- [ ] Open **Integrations → External MCP**. In **Add MCP server**, fill **Name**, choose **Streamable HTTP** in **Transport**, fill **URL** for a disposable loopback fixture, and click **Add server**. Try an invalid URL first. For a trusted stdio fixture choose **Stdio**, fill **Name**, **Command**, and **Arguments**, and click **Add server**. Try invalid JSON in **Arguments** before supplying the valid array.
- [ ] Assign a fake saved secret using **Bearer token** for HTTP or **Environment secret** and **Environment variable** for stdio. Click **Save credential**, then **Check connection**. Confirm the tool appears. Exercise **None** and restore the credential. Use the **Grant for …** selectors to try **No access**, **Allow read**, and **Allow writes** on disposable tools without executing a write.
- [ ] Restart the host before clicking **Check connection**. Visit **External MCP** and **Always allow**. Confirm the saved grant, **Stale** label, and last verified time. Try revoking with **No access** from the stale selector. Check that granting new access requires a successful check.
- [ ] Restore an **Allow read** grant, restart, then ask in Chat for granted MCP tools and one fixture read. Confirm the catalog shows the stale read before the call, only the selected source reconnects, and the read succeeds without a manual check. Reopen Integrations and verify **Ready**. If a saved View binds to that read, exercise its refresh after restart as well.
- [ ] Repeat with a changed tool schema or read annotation and with the server offline. Verify the call is refused and the connection shows the resulting state. Revert the fixture and use **Check connection**. Confirm no fake secret value appears in chat, tool descriptions, or the saved catalog. Use **Remove server** to remove the disposable connection.
- [ ] The repository's [loopback credential fixture](stress/fixtures/secrets-mcp.mjs) can supply the HTTP read. Launch it with the SHA-256 digest of a fake secret, use the printed port, and supply the saved secret ID as its `credentialId` argument. Use the same fake value in the Secrets editor.

### Web results and citations

- [ ] In **Agent Plugins**, enable **Web Search**. Ask for public sources on a neutral topic. Check the returned source, observed time, status, and snippet for every displayed row. Sort the table using the **Source**, **Observed**, **Status**, and **Snippet** headings. Click the citation links after sorting and verify they still open the right source.
- [ ] Ask to verify a public listing that redirects or declares a canonical URL. Confirm the result links to its canonical destination and uses the fetch observation time for verified claims. Try an unavailable source and verify the output identifies the remaining evidence as unverified.
- [ ] Ask for a comparison with one direct listing, one aggregator listing, and one ended offer or closed posting. Verify the source and observation time on each row, an explicit **Aggregator** or **Expired** label where supported, and no expired price in the current-price column. Repeat with a source whose freshness cannot be established and check for **Unverified**.
- [ ] If checking Brave, have the assistant open **Connect Brave Search**. Exercise the **API key** field, **Save key**, and **Cancel** with a disposable credential. Repeat the search with Brave and check the same fields and links. Check error handling with an invalid fixture key or a provider limit.

## Verification

`npm run gates` passed lint, TypeScript, and the production build. Vite reported its chunk-size advisory. The browser checks above remain for the owner. No automated test suites ran.
