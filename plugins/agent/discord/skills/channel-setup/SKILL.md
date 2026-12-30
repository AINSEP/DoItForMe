---
name: channel-setup
description: Connect a Discord bot and pair your Discord account with Do It For Me.
---

1. Create a dedicated application and bot in the Discord Developer Portal. Install it in your server with the bot scope. For selected server channels, grant View Channel, Send Messages, and Read Message History. For a selected thread, grant Send Messages in Threads and add the thread ID explicitly. Enable Message Content Intent in the Bot settings when using server channels. Make sure your Discord user can DM the bot.
2. Get the bot token from the Bot settings. For server channels, turn on Developer Mode in Discord and use Copy Channel ID for each channel or thread you want Do It For Me to receive in.
3. Enable Discord in Plugins. Open Settings → Messaging → Connect Discord bot. In **Discord API keys**, enter one line of JSON such as `{"botToken":"…","channelIds":["123456789012345678"]}`. Use `[]` for DMs only. The list accepts up to 32 channel or thread IDs. Save and connect through this modal.
4. Get a pairing code. Send the plain-text command to the bot in a DM or in a selected private channel whose members you trust. The code expires in five minutes. Once paired, only that Discord user can message Do It For Me in DMs and selected channels.
5. Send a short message. It opens a Do It For Me chat and, with a compatible agent selected, returns a Discord reply to the original message. People with access to a selected channel can read the reply there. Keep Do It For Me running for the Gateway connection.
6. For a separate outbound message, ask the Do It For Me assistant to send the exact text to Discord. Review the paired conversation and text in the approval before sending. A successful API response returns an acceptance receipt. If the outcome is unknown, look in Discord before attempting another send. To act on a task review, use Discord's Reply on the review message and enter `approve` or `reject`.

[Discord bot setup](https://docs.discord.com/developers/quick-start/getting-started), [Discord Gateway intents](https://docs.discord.com/developers/events/gateway#gateway-intents).
