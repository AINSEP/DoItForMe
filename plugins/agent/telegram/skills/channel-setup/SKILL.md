---
name: channel-setup
description: Connect and pair a Telegram bot for phone tasks and notifications.
---

Enable this plugin and open the secure in-chat card with `secrets.requestCredential` and input `{"pluginId":"telegram","target":"token"}`. The user enters the token for a dedicated polling bot created with BotFather in the card. Continue in Settings → Messaging and send the pairing command to the bot in a private chat. Send a text request to start a run, then open Tasks → Needs you for its transcript and action reviews. Follow the approval message or use /approve <id> or /deny <id> after reviewing the action. Use /status to see the current or latest run, /stop to stop the current run, and /new to start a fresh conversation.
