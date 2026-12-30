---
name: channel-setup
description: Connect a Slack Socket Mode app and pair your Slack account with Do It For Me.
---

1. Create a dedicated Slack app in the workspace you want to use. Enable Socket Mode and create an app-level token with the `connections:write` scope. In App Home, enable the Messages tab and allow users to send messages.
2. In OAuth & Permissions, give the bot `chat:write` and `im:history`. For selected public channels add `channels:history`. For selected private channels add `groups:history`. Enable Event Subscriptions and subscribe to the corresponding bot events `message.im`, `message.channels`, and `message.groups`. Install or reinstall the app. Get the bot token. Invite the bot into every channel you plan to select and copy each channel ID from Slack.
3. Enable Slack in Plugins. Open Settings → Messaging → Connect Slack app. In **Slack API keys**, enter one line of JSON such as `{"appToken":"…","botToken":"…","channelIds":["C0123456789"]}`. Use `[]` for DMs only. The list accepts up to 32 public or private channel IDs. Save and connect through this modal.
4. Get a pairing code. Send the displayed plain-text command in a DM to the app or in a selected private channel whose members you trust. The command expires in five minutes. After Do It For Me shows Paired, messages from that Slack user can reach Do It For Me in DMs and in the listed channels. Other Slack users are ignored.
5. Send a short message from the paired Slack user. It opens a Do It For Me chat and, with a compatible agent selected, returns an answer in the same Slack thread. People with access to a selected channel can read the reply there. Keep Do It For Me running for Socket Mode.
6. For a separate outbound message, ask the Do It For Me assistant to send the exact text to Slack. The confirmation identifies the paired conversation. Cancel or approve it there. The receipt reports Slack acceptance and a message ID. If the outcome is unknown, check Slack for the message before attempting another send. For task reviews, reply with `approve` or `reject` in the review message's Slack thread.

[Slack Socket Mode](https://docs.slack.dev/apis/events-api/using-socket-mode/), [Slack bot event subscriptions](https://docs.slack.dev/apis/events-api/).
