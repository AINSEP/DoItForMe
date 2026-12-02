---
name: channel-setup
description: Connect and pair a Telegram bot for notifications and approval replies.
---

Enable this plugin and open the secure in-chat card with `secrets.requestCredential` and input `{"pluginId":"telegram","target":"token"}`. The user enters the token for a dedicated polling bot created with BotFather in the card. Continue in Settings → Messaging and send the pairing command to the bot in a private chat. Review requests in DIFM before replying to the bot with approve or reject.
