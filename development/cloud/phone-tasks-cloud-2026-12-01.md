# Phone tasks · December 1, 2026

Branch `cloud/phone-tasks` starts at `origin/main` commit `9b63b76`.

## Built

- A private paired chat starts a DIFM assistant run with the selected Codex or Claude agent. One run is active per pairing. Follow-up requests use the recent conversation until `/new`.
- The phone profile exposes public web reads, explicitly read-only MCP tools, approved calls to MCP tools with a write grant, and local result-file creation. Existing integration grants and task-plugin write restrictions still apply. Each protected call waits on its own review, expires after three minutes, and is checked again before execution.
- The paired chat receives start and progress messages, a final answer with a result link, and up to six attachments. The run can produce a text PDF, a CSV, or a PNG bar chart. Attachments stay in Library and are linked from the run.
- Work → Inbox lists phone runs with their channel, time and status. Each run opens a transcript with the request, assistant reply, tool activity, action reviews and attachments.

## Unverified

Live browser, CLI, and provider interactions await the owner's hand-check. Use disposable provider accounts and an external MCP fixture that can show the number of write calls it received. The final `npm run gates` passed lint, TypeScript and the production build. Vite reported its large-chunk advisory. No automated test suites ran.

## Browser-mode owner hand-check

Start the browser app with `npm run dev` in the branch. Use a disposable DIFM profile and the normal DIFM vault configuration. For a link that opens on the phone, set `DIFM_PHONE_RESULT_URL` to the already reachable HTTPS URL for the same authenticated DIFM browser deployment before starting it. Browser mode otherwise uses its loopback app URL. Packaged Electron uses a `difm://` result link when an HTTPS URL is absent. The result link carries the run ID. DIFM's normal access checks still apply.

### Connect the channels

- In Agent Plugins, enable the Telegram and WhatsApp switches one at a time. In Settings → Messaging, verify each card shows the expected channel, instructions and connection status.
- In each credential field, check masking and the show/hide control. Try an invalid credential and **Connect bot** or **Connect business number**, check the error, and then connect with the disposable credential. Check that the field clears after submission.
- Click **Get a pairing code**. Check the account label, read-only command field, field selection on focus and expiration time. Click **Get a new code**, send the old command and confirm that it does not pair. Send the new command in the intended private chat and confirm the **Paired** state.
- For WhatsApp, complete the channel setup skill's webhook steps before pairing. Confirm that the configured webhook can reach the running DIFM instance.
- Use **Unpair**, verify that a request from the previous chat creates no run, then pair again. Use **Disconnect bot** or **Disconnect business number** and verify the credential form returns. Reconnect and pair for the following checks.
- In the assistant picker, select an installed, signed-in Codex or Claude engine, model and reasoning setting. Run the flow with each supported engine. Select an unavailable engine once and check that the phone receives a failure and the Inbox keeps the request.

### Run and review

- Send an ordinary request in each chat. Check the start message, same-chat delivery, title, channel, date and Running status in **Work → Inbox → Phone runs**. While it runs, send a second request and verify that DIFM reports that it is busy. Leave a long run open to see a progress message.
- Open the run title. Check **Back to Inbox**, **Stop run**, the channel and status, and the transcript. Expand and collapse **Tool activity** and check that calls and results are legible. Confirm the final answer and link arrive in the original chat and the link opens this exact run.
- Send a follow-up that depends on the earlier answer. Send `/new` and repeat the follow-up to check that earlier context is cleared. Previously saved runs should still open in Inbox. Send `/status` during a run, during approval and after completion.
- Start two longer runs and stop each in a different way using **Stop run** and `/stop`. Confirm the stopped state and saved transcript. Try `/new` while a run is active and check the response. Verify the response to an unknown command and to `/approve` without an ID.
- In Integrations, explicitly grant Read to a disposable MCP tool advertised as read-only and Write to a disposable MCP tool that records calls. If a task plugin enforces external reads only, use its switch in the disposable profile to exercise both that restriction and the write-review path. Ask for a read, then a write. Check the review's tool and server labels, ID, argument text, expiration and Waiting for approval state. Confirm that the write count stays at zero before a decision.
- Click **Approve action** on one review and **Deny action** on another. Check approved and denied states, the resumed phone response and the remote write count. Repeat from the paired chat using `/approve <id>`, `/deny <id>`, and exact replies of `approve` and `deny` to the review prompts. Also exercise the existing `reject` reply.
- Send an approval as a reply to an unrelated message, from a different peer, from the other paired channel and with a stale ID. Check that none can execute the effect. Approve concurrently from Inbox and the matching chat and check that only one call executes. Revoke a Write grant while its review is open and confirm that even an approval cannot execute the call.
- Let a review expire, then repeat while stopping, unpairing or quitting DIFM. Check that no write executes. Reopen DIFM and confirm previously saved runs still open and interrupted reviews cannot resume.
- Ask the assistant to use native shell, arbitrary local-file access, personal MCP or a credential tool. Check that those capabilities are absent from the phone run. Check that the regular desktop assistant still uses its usual profile.
- Open enough saved runs to exercise **Older runs** and **Newer runs**. Check ordering, status changes and opening an older run. Reload a detail URL directly.

### Deliverables

- Ask for a short PDF report, a CSV table and a PNG bar chart in one request. Open all three attachments on each phone channel and compare the contents with the request. WhatsApp sends the CSV bytes using its supported text document media type and retains the CSV filename.
- Follow each attachment link in the Inbox transcript to the corresponding Library details. Confirm the PDF viewer, spreadsheet canvas and image preview load in the Library modal. Use **Save a copy** for the PDF and image and **Export original** for the CSV. Exercise **Close** and Escape, and use browser Back to return to the run.
- On disposable attachments, try the **Tags** field and **Save tags**, the **Task** selector and **Attach to task**, and **Share with assistant**, **Copy reference**, and **Stop sharing**. Use **Delete** on a disposable file, exercise **Cancel** and then confirm deletion, and check that the transcript retains the attachment name.
- Try a CSV cell beginning with a formula character and confirm it opens as text. Try a request beyond the attachment count or size limit and check the tool feedback. Simulate a channel attachment delivery failure and confirm the file remains available through the full result.
- Disconnect the provider while a run is active. Check that a later pairing does not receive the earlier run's output and the owner can still open the saved run in DIFM. Repeat with both channels paired to check that replies and files stay with the channel that received the request.

## Channel contract

The app dispatches through the existing trusted bundled channel contribution. A channel uses `channel_receive` or `channel_webhook` for inbound events and `channel_deliver` for text. A polling adapter can supply the provider message timestamp in epoch milliseconds as `at` to filter out pre-pairing updates. Webhook adapters continue to validate and normalize provider events before returning them.

Declare `attachments: true` in the channel contribution to implement `channel_attach`. It receives `credential`, `peer` and `attachment: { name, mime, base64 }` and returns the usual delivery result. The app resolves the credential and original pairing before each send. An adapter without file delivery still receives the result link. Provider credential formats, endpoints and media handling belong in the channel plugin.
