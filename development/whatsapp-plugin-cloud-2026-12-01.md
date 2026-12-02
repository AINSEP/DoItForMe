# WhatsApp channel plugin · 2026-12-01

Implemented on the local `local/whatsapp-plugin` worktree from `89286f3`.

- The bundled WhatsApp plugin uses the Weather stdio MCP layout and the shared channel settings and vault. It verifies Meta's callback challenge and signed webhook bytes, matches the configured business number, and sends text through Graph API v27.0. The listener opens on loopback port 8188 only while this channel is enabled and connected. The owner provides the public HTTPS tunnel or reverse proxy.
- The host enforces a five-minute one-time pairing code, a five-attempt-per-minute pairing limit, and an exact direct-chat allowlist. It ignores stale text, deduplicates accepted webhook message IDs across restarts, and admits up to 12 paired messages per minute. Each ordinary message opens a desktop chat. An idle, compatible selected agent can add a text-only local answer. Messages received while that agent is busy still open a chat for the owner to continue.
- The generic `message.send` command is exposed as the MCP tool `message_send` for WhatsApp and Telegram. The host reviews the exact channel, account, recipient, and text, and rechecks the pairing before dispatch. WhatsApp returns an acceptance receipt with a provider ID. The read-only `message_status` tool shows later signed status events for that ID. A transport failure after dispatch can return `unknown`. Check the chat before attempting another send.

## Owner hand-check

1. Use a disposable DIFM profile and Meta test number. Follow the WhatsApp `channel-setup` skill to connect the account and verify the callback through HTTPS. Confirm that an incorrect verify token, an unsigned POST, and a tampered body are rejected. Verify the app's subscription to the WABA and the `messages` field.
2. Check a wrong code, a replaced or expired code, and more than five attempts in a minute. Pair with a fresh code. Send text from the owner and from another number. Confirm a chat appears only for the owner, then replay a valid signed event and confirm it appears once. Reopen Chats if it was already visible. Verify that disconnect and disable close the listener and unpair revokes authorization.
3. With a compatible selected agent, ask it to send a short WhatsApp message within Meta's customer service window. Cancel once and confirm no message arrives. Approve once, check the exact recipient and text on the confirmation, and compare the returned ID and subsequent receipt with the handset. Confirm a timed-out or interrupted send surfaces as unknown without replay. Repeat the approve and cancel checks with a paired Telegram bot.
4. Exercise quoted task approval replies, notifications, the free-form send outside Meta's customer service window, and restarts. The phone, public callback, vault setup, and host dialogs require live hand-checks.

## Verification

`npm run gates` passed in one run. Live Meta, Telegram, and app flows require the hand-checks above.
