# Hermes tools and messaging in Do It For Me

2026-12-01 · Hermes checkout `64a0dbbc`

Hermes can work on a task while you are away and return the result to a chat you already use.
Its toolsets are menus of abilities. Its gateway connects those abilities to chats and checks
who may use them. DIFM can keep its three engines and add the parts that make the experience
work across them. [Hermes architecture](hermes-architecture.md) · [Code walkthrough](hermes-code-walkthrough.md)

## What Hermes tools do

| Hermes tool | What you can ask it to do |
| --- | --- |
| Web search | Find public pages and return titles, links and short descriptions. |
| Web extract | Read the contents of supplied URLs and return bounded text or Markdown for comparison or summarizing. |
| Browser | Navigate a live page, inspect it, click, type and take screenshots. Useful for interactive sites and forms. |
| Vision | Describe or read an image or screenshot using a vision model. |
| Text to speech | Read text aloud and produce an audio file or a voice message where the chat supports it. |
| Image generation | Create an image from a description through a configured provider. |
| Execute code | Run Python in a session kernel and call a limited set of tools from the script, useful for batching repetitive work. |
| Delegate | Give a subtask to another agent with its own context and collect its result. |
| Files | Search, read, write and patch files in the working environment. |
| Terminal | Run shell commands and check or stop background processes. Hermes can run them locally or use a configured remote or container backend. |

Hermes also has notes and conversation search, skills, task lists, clarification prompts,
schedules, and optional media and chat administration tools. Its presets vary by surface,
with plugins adding tools or supplying providers behind the same tool names.
[Hermes toolsets](https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/toolsets.py)

## What the three engines already bring

| Ability | Claude Code | Codex | OpenCode |
| --- | --- | --- | --- |
| Files and terminal | Read, search, edit and shell | Workspace files, patches and commands | Read, search, patch and shell |
| Web search | Built-in WebSearch where available | Built-in search, cached or live depending on configuration | Built-in search with a configured provider |
| Read a URL | WebFetch | Web search or a permitted command. Use MCP for consistent page extraction. | Webfetch |
| See an image | Image input and local image reads with supported models | Image attachments and local image viewing | Image attachments and image reads with supported models |
| Delegate | Agent tool | Subagents where enabled | Subagent tool |
| Programmable tool batches | Shell scripts | Shell scripts | Code Mode runs scripts that call exposed tools |

All three can use MCP, a standard way to give an engine tools the app controls. A feature
listed here belongs to the engine. What DIFM offers on a particular run also depends on its
adapter, permissions, engine version and model. OpenCode's image generation is experimental
and requires a compatible provider. Its desktop browser belongs to OpenCode's desktop app.
[Claude Code tools](https://code.claude.com/docs/en/how-claude-code-works) · [Codex CLI](https://learn.chatgpt.com/docs/cli) · [Codex web search](https://learn.chatgpt.com/docs/web-search) · [OpenCode tools](https://opencode.ai/docs/tools/)

## What DIFM should add

| Priority | Capability | Where it belongs |
| --- | --- | --- |
| P0 · first slice | Telegram notifications and exact review replies | Messaging module with a Telegram adapter. The app connects approvals, the vault and the notification outbox. |
| P1 · next | Read-only web extraction and, where the engine needs it, search | An approved research MCP server with URL, size and source controls. Attach it to a research plugin if the workflow needs instructions. |
| P1 · next | Work on a Chrome tab the owner chooses | The browser-control module with scoped MCP tools and the Chrome companion already planned by DIFM. |
| P1 · next | Read an image or screenshot consistently across engines | A scoped attachment-reading MCP tool with an optional vision-provider adapter for engines or models that need it. |
| P2 · on demand | Text to speech and image generation | Vendor plugins or MCP integrations using existing Jini media providers, with vault-backed credentials and review of paid actions. |
| P2 · on demand | Multi-step scripts and delegation | Prefer native engine abilities and DIFM's task runner. Add a sandboxed batch tool or durable task handoffs only for workflows that need them. |
| Provided by engines | Files, patches and terminal | Keep engine tools and DIFM's grants. Use scoped MCP tools for app records, selected attachments and PDFs. |

## Where Hermes can talk to you

| Platform | How Hermes uses it |
| --- | --- |
| Telegram | Bot chats for DMs, permitted groups and scheduled updates. |
| Signal | Private and allowed group chats through a `signal-cli` service. |
| WhatsApp | Chat through a local WhatsApp Web bridge, or through Meta's Business Cloud API with webhooks. |
| Slack | A Slack app in DMs, channels and threads through Socket Mode. |
| Discord | A bot for permitted DMs, server channels and threads. Separate tools can read and administer a server. |
| Email | Polls IMAP for messages and replies in email threads over SMTP. |
| iMessage | BlueBubbles relays through a Mac server. Photon offers a separate iMessage bridge. |
| Teams, Google Chat, Mattermost | Workspace chat through each platform's app or bot connection. |
| Matrix, SimpleX, LINE, IRC | Chat over each network's homeserver, local service, webhook or server connection. |
| SMS and ntfy | Phone texts via Twilio, or push messages via an ntfy topic. |
| Buzz, Raft, A2A | Community chat, a shared agent workspace, and agent-to-agent messaging respectively. |

The gateway gives these platform plugins a common interface for sending and receiving.
Hermes denies unknown senders by default. It checks the sender and chat against pairing
grants and allowlists before opening an agent turn. In pairing mode, a new DM receives a one-time code that the operator approves
locally. Codes expire and attempts are rate-limited.
[Platform plugins](https://github.com/NousResearch/hermes-agent/tree/64a0dbbceddb39f81e54f01cc83b48d403b40274/plugins/platforms) · [Pairing store](https://github.com/NousResearch/hermes-agent/blob/64a0dbbceddb39f81e54f01cc83b48d403b40274/gateway/pairing.py)

Hermes saves a scheduled run's result and separately resolves where to send it. A job can
return to its original chat or thread, use a default chat, or name a destination. Delivery
can fail after a job succeeds. Hermes can queue the send and mark an interrupted send
unknown without running the job again. [Delivery walkthrough](hermes-code-walkthrough.md#6-retry-delivery-without-rerunning-the-task)

## How DIFM messaging works

1. In **Settings → Messaging**, connect a dedicated Telegram bot. DIFM stores its token in
   the encrypted vault. Generate a one-time code in DIFM and DM it to the bot within five
   minutes. DIFM remembers that one private chat and sender. Unpair revokes the connection to
   that chat, including outstanding review replies.
2. While DIFM is open, task and schedule notifications go to that chat through the existing
   outbox. The chat gets a status or review reference. Work, task details and drafts stay in DIFM.
3. Read the referenced review in **Work**. Use Telegram's Reply action on that message and
   type **approve** or **reject**. Before recording the decision, DIFM checks that you are
   still paired and the exact task review is pending, unexpired and current. Choose
   **Continue** in DIFM after approving. Other inbound messages are ignored and logged by reason.

Only Telegram ships in this slice. Full inbound chat can follow after pairing and explicit
sender and chat allowlists are in place. No unattended pay, send on your behalf, or delete
actions. The bot can deliver the notifications you enable. [Telegram Bot API](https://core.telegram.org/bots/api)
