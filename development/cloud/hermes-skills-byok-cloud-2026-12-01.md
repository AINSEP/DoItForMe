# Reviewed skill learning and Fast (API key)

Built on `cloud/hermes-skills-byok` from `origin/main` at `9b63b76`. Browser interactions, provider responses, and phone delivery are unverified. Run the owner checks below in browser mode using a disposable profile, disposable messaging accounts, and provider keys entered directly in the API keys dialog.

Accepted skills are stored as plain `skills/<name>/SKILL.md` files inside version directories under the app profile's `agent-plugins/learned-skills` directory. The first accepted edit to an installed skill preserves its effective original as version 1. A rollback adds a new current version. Usage counts distinct runs that read a skill through a tool. Archived skills keep their Markdown, versions, and usage.

The Fast engine uses the existing encrypted vault and published Jini provider adapters. Chat uses the same run-authenticated tool path as the CLI engines, including confirmation and receipts. API schedules and paired inbound messages use a restricted skill-read surface and draft text. Paired phone messages create local Chats with the assistant reply. An outgoing message still uses its existing confirmation and receipt flow.

## Owner browser-mode hand-check

Start browser mode with `DIFM_USER_DATA_DIR="$PWD/.difm-dev-data/hermes-skills-byok" npm run dev` and use the printed loopback URL. Use a signed-in CLI for the first pass.

### Skills

- [ ] Open **Skills**, switch to **Add a skill**, follow **Add an agent plugin**, and return to **Skills**. Enable an agent plugin with a small skill and confirm its installed skill is listed.
- [ ] In **Chat**, send a repeatable formatting request, such as turning a plain meeting agenda into time-boxed bullets with one owner per item. Check that a failed or stopped reply cannot be marked. After a successful answer, click **Mark successful**, look for the in-progress state, and check **Open Skills** if a proposal appears. With two successful replies, use the **Reply** dropdown to mark an earlier one and confirm the proposal reflects that exchange.
- [ ] Send a one-off prompt with no reusable procedure and mark the reply. Check the no-proposal state. If generation fails or is interrupted by closing the app, reopen the chat, use **Retry skill review**, and confirm at most one proposal appears for the run.
- [ ] Under **Skill proposals**, click **Review**. Check the skill name, additions, removals, context lines, and scrollable raw Markdown. Use **Close** and Escape and confirm the proposal stays pending. Click **Reject** on one proposal and verify the rejected state in chat and that no skill was added or changed. Open a second proposal and click **Accept**. Check **Versioned skills** and confirm the accepted Markdown survives browser reload and app restart.
- [ ] For an edit, explicitly ask the assistant to use an enabled installed skill by name and apply a reusable correction. Mark the run, click **Review**, and verify the diff is against that skill's effective text. Accept it and see versions 1 and 2. When two proposals start from the same base, accept one and verify the other cannot overwrite the newer version. Use **Reject** and **Close** to clear the stale review.
- [ ] Click **History**. Use the **Version** field to preview current and earlier Markdown. Check the current-version marker, creation times, current usage count, and last-used time. Select the original and click **Roll back to this version**. Check that it becomes a new version and the intervening revision remains selectable. Use the **Close** button and Escape.
- [ ] Ask Chat to read the accepted skill twice in one run and again in another. Check **History** for one use per run. Click **Archive**, reopen **History**, and check that the skill is unavailable to the assistant and remains in the versioned list with preserved usage. Click **Restore** and confirm a fresh run can read it again, including a read via the CLI. For an installed skill, check both a by-name and a direct file read while archived.
- [ ] For a managed installed skill, verify the plugin inspector's manual improvement controls direct the owner to Skills. Ask Chat to save a skill directly and verify it leaves the accepted Markdown intact.

### Keys and Chat

- [ ] In **Settings → AI agent**, switch **Local CLI** and **BYOK**. Visit **Manage saved keys in Secrets** and open **API keys** from both entry points. Before adding a key, verify the conversation and schedule engine pickers offer CLI choices. Use **Rescan PATH** and confirm the CLI count excludes Fast.
- [ ] In **API keys**, try **Close** and Escape with an unsaved value. Reopen, use the **Provider** dropdown for Anthropic, OpenAI, and Gemini, and inspect each model preset. Use the **API key** field and its show/hide button, try a blank or malformed value, then use **Save API key**. Repeat for all three presets where keys are available. Reopen the dialog and verify saved providers are marked and disabled. Check the masked rows and **Used by Fast (API key)** in Secrets.
- [ ] In the assistant engine picker, choose **Fast (API key)**, open **Model**, and run a short plain-text prompt with each saved preset. Send a prompt that asks for a card or pie chart. Confirm the card renders, survives reload, and can be edited through the assistant. Exercise **Send**, **Stop**, and retry after failure. Switch back to a CLI and confirm it remains usable. In a profile with a key but no detected CLI, check **Use Fast (API key)** requires an explicit click.
- [ ] In **Secrets**, click **Rotate** and test **New secret value**, show/hide, **Cancel**, and **Save new value**. Try one invalid provider key and verify that a run reports a useful error with no raw key in the chat, logs, or tool receipt. Restore the valid key and retry. Click **Delete**, try **Cancel**, then use **Delete secret**. Check that the removed preset disappears, other keys work, and removing the last key removes Fast from the pickers.
- [ ] Repeat a confirmation-backed tool request in Fast and a CLI using disposable records or a paired test recipient. Review the exact operation, press **Cancel** once, then **Confirm** or the tool's named accept button once. Check the side effect and the associated receipt. If a tool returns a credential card, use its masked **API key** field, show/hide button, **Cancel**, and **Save key**. Verify the provider receives only the safe result.

### Schedules

- [ ] Open **Schedules → New schedule** and check **Name**, **Time zone**, **Repeat**, and its **Minute of the hour**, **Local time**, **Day**, and **Cron expression** variants. In **Job**, choose **Run a prompt**, set **Engine** to **Fast (API key)**, and choose a saved **API model**. Verify switching to a CLI restores **Model (optional)**.
- [ ] Exercise **Prompt**, **Task template (optional)**, **Draft kind** where present, **Public URL (optional)**, **Feed reader** where present, **Reported token budget**, **Time limit (seconds)**, **Enabled**, and **Run once on launch after missed runs**. Use **Cancel**, then **Create schedule**. Open **Edit**, change a preset, and use **Save changes**. Use **Run now**, **History**, and **Run log**, then **Show all run history** and **Load older runs** if there are more entries. Check text or the template draft and reported usage.
- [ ] Test **Pause** and **Resume** and let one schedule fire on its cadence. Use **Run now** with a missing key and verify there is no completed draft. Check **Edit** reports an unavailable preset. Restore the key or choose another preset explicitly. Open **Delete**, dismiss its confirmation once, then confirm on the disposable schedule. If an assistant creates a schedule proposal, check both **Confirm and create** and **Dismiss**.

### Phone and messaging

- [ ] Enable the Telegram and WhatsApp agent plugins and open **Settings → Messaging**. Use the **Bot token** or WhatsApp credential field and its show/hide button. Use **Connect bot** or the WhatsApp **Connect** button, then **Get a pairing code**. Focus and copy the read-only command field, use **Get a new code** to replace it, and pair from the phone. For WhatsApp, complete the signed webhook setup described by its **channel-setup** skill. Check **Unpair** and **Disconnect** with the disposable accounts.
- [ ] Select Fast in the assistant. Send two short, ordinary messages from each paired phone client. Open or reload **Chat history** and confirm each inbound message has a local assistant turn on the selected API engine. Verify an unpaired sender cannot trigger a run. Check a quoted approval reply still follows its existing task approval route. For outbound sends, compare canceled and approved tool calls, the actual handset delivery, and the **message_status** receipt.
- [ ] At a narrow browser viewport, repeat the engine and model pickers, API keys dialog, review diff, and History controls. Check keyboard focus, Escape, scrolling, and visibility of the action buttons.

## Verification

`npm run gates` passed lint, type checking, and the app builds. Browser and live service results are pending the owner hand-check.
