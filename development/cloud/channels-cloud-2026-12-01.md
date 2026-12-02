# Channel plugins · December 1, 2026

Built on `cloud/channels` from `origin/main` at `9b63b76`. Browser flows and live provider delivery are unverified.

Slack uses Socket Mode. Discord uses the bot Gateway. Signal polls a user-run signal-cli REST endpoint in normal or native mode. Email polls the IMAP INBOX over TLS and sends through SMTP with implicit TLS or required STARTTLS. The four channels are bundled in Plugins with setup links and a `channel-setup` skill.

DIFM verifies and saves credentials from the channel API keys modal under Settings → Messaging. The host issues five-minute, single-use codes, admits at most five pairing attempts per minute per account, and accepts up to 12 messages per minute from the paired sender. Slack and Discord allow that sender to message DIFM in DMs and explicitly selected channels. The conversation used for pairing is the destination for notifications and approved `message_send` calls. A successful automatic answer goes to the originating conversation. Email and Slack deliver results in the source thread, Discord replies to the source message, and Signal returns the answer to the paired private chat. A compatible agent must be selected to produce a reply. Each inbound prompt is also saved as its own DIFM chat.

## Owner hand-check in browser mode

Use a disposable DIFM browser profile, one dedicated integration account per provider, a compatible selected agent, and a second sender you control. Start browser mode with `npm run dev` and open the printed URL. Use disposable credentials and message text in the checks.

### Plugins catalog

- [ ] In **Plugins → Installed** and **Agent Plugins → Installed**, find Slack, Discord, Signal, and Email with their bundled labels and descriptions.
- [ ] Click each **Setup** link. Confirm it opens the expected provider documentation. Open the eye **Details** button for each plugin. Select `plugin.json`, `mcp.json`, and `skills/channel-setup/SKILL.md` in the file list. Check the channel ID, the message send and status keywords, the setup instructions, and the absence of saved credential values. Close the details modal with its close button and check focus returns to the catalog.
- [ ] Use each enable switch. Open **Settings → Messaging** and check that each enabled channel appears. Return to Plugins and switch one off. Reload Messaging and confirm its settings and sends become unavailable while it is disabled. Re-enable it to continue.

### API keys and pairing

Repeat these steps for all four channels.

- [ ] Click the setup help link in Messaging and confirm its destination. Use **Connect Slack app**, **Connect Discord bot**, **Connect Signal account**, or **Connect mailbox** to open the corresponding **API keys** modal.
- [ ] Check the modal heading, setup instructions, setup link, credential field label, and keyboard focus. Tab through the field, its show/hide control, **Save and connect**, and **Cancel**. Type a disposable value, toggle its visibility, and submit an empty field to check the required-field state.
- [ ] Click **Cancel** with a value entered. Reopen and confirm the field is empty. Repeat using Escape. Submit malformed JSON, then valid JSON with an incorrect credential. Check **Connecting…**, disabled controls while saving, the error inside the modal, and the cleared credential field.
- [ ] Enter the valid configuration from the plugin's setup skill. Verify the fields for that provider using the table below. Click **Save and connect**, check that the modal closes, and confirm the displayed account and **Ready to pair** status contain no credentials.
- [ ] Click **Get a pairing code**. Tab to the read-only command field, focus it to select the command, and check the expiration text. Send a wrong code, replace it with **Get a new code**, and send the old code. Try an expired code. Try six distinct wrong messages inside one minute and send a fresh valid code within that window. Check that the rate limit blocks it. After the window resets, send a fresh code once, see **Paired**, and replay it. Confirm the replay creates no chat or new pairing.
- [ ] With a disposable paired account, send a prompt from a second user and a prompt from the owner. Open **Chats** and check that only the owner prompt appears with the channel name and that the answer reaches its original conversation. Replay the same provider event where possible and check that it produces a single chat. For the receive rate limit, send more than 12 distinct short messages within a minute and count admitted chats.
- [ ] Click **Unpair** and confirm the channel returns to **Ready to pair** and drops new prompts. Pair again. Click **Disconnect Slack app**, **Disconnect Discord bot**, **Disconnect Signal account**, or **Disconnect mailbox**. Check that the account disappears and the **Connect** button reopens an empty modal. Restart browser mode, then verify a connected pairing survives restart and a disconnected credential stays removed.

| Channel | Credential fields and provider checks |
| --- | --- |
| Slack | Set `appToken`, `botToken`, and `channelIds`. Try an empty list for DMs. Test with two selected channel IDs, a separate unlisted channel, and a second workspace or user. Confirm only the paired user in approved locations opens chats and receives thread replies. Test a Socket Mode reconnect and a bot with no access to a selected channel. |
| Discord | Set `botToken` and `channelIds`. Test DMs, two selected channels or threads, and an unlisted channel. Toggle Message Content Intent in the test bot and confirm selected-channel setup requires it. Check in-channel replies, Gateway reconnect, and that bot or webhook messages are ignored. |
| Signal | Set `baseUrl`, `number`, and optional `bearerToken` for an authenticated proxy. Try a wrong account, a wrong bearer value, and a remote HTTP origin. Test private messages from owner and stranger, a group message, and loss and restoration of the endpoint. |
| Email | Set `address`, `authservId`, both `host`, `user`, and `password` groups, optional ports, and SMTP `security`. Test implicit TLS and STARTTLS, invalid credentials, and required TLS. Check that the plugin polls INBOX without marking mail read. Test a missing or failed DMARC result, a second sender, an auto-reply, and older mail. Confirm that a normal paired message and a reply thread in the mail client with the expected subject, In-Reply-To, and References. |

### Sends, approvals, and delivery

- [ ] In browser chat, select a compatible agent and ask it to send exact text with each channel ID. Inspect **Confirm external message request**. Check the channel, account, paired recipient, and full text in the browser dialog. Click **Cancel** once for every channel and confirm nothing arrives. Repeat and click **OK** to approve. Confirm a single message arrives and that `message_status` for its returned ID reports the recorded acceptance.
- [ ] Exercise a known provider rejection and a rate limit or SMTP deferral with disposable accounts. Check the outcome and absence of a duplicate send. With a controllable test endpoint or proxy, let a send reach the provider and then drop the response. Check that DIFM reports `unknown` and sends no automatic retry.
- [ ] Change or remove the pairing while a send is awaiting confirmation when the browser permits it. Confirming the old review should send nothing to either destination. Try requesting a separate outbound send from an incoming channel turn and confirm the turn cannot invoke external writes.
- [ ] Trigger a task review with **Settings → Notifications** configured to deliver it. In the paired channel, test an unquoted decision, a quote of an unrelated message, and a valid quote or threaded reply with **approve** or **reject**. Check the matching review in **Work**. Check quiet hours and channel disable with a pending notification.
- [ ] Smoke-check the shared API keys modal with Telegram and WhatsApp using their existing credential shapes. Check connect, mask and reveal, cancel, pair, unpair, and disconnect.

## Verification

`npm run gates` passed. Live accounts and browser interactions are reserved for the owner checklist.
