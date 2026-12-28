# Four tool restrictions removed

Owner decision: no restrictions on the assistant's tools. Cards stay for deleting, paying, sending money, and the send or publish cards.

## What changed

1. Outside (MCP) tools run without a read or write grant. `integration.grant`, the grant dropdowns and the Always allow tab are gone. A tool counts as a read only when its server declares `readOnlyHint` and Jini's card rule names no action in it.
2. Plugin controls need no per-target grant. The grant list in plugin Settings is gone. Scripts and scenes still show the first-run card, because nothing says what they do.
3. Task runs can change outside services and send messages (with the send card). A task type with `readOnlyExternalTools` (Apply to Jobs) asks before every outside call that is not a read. Channel messages and phone calls can browse read-only.
4. `plugin.callRead` and `plugin.control` work for installed plugins by handing the call to `integration.call`, so the same cards apply.

`plugin.controlSettings.disconnect` is now open to the assistant, behind a card.

The sandboxed frame for plugin pages is unchanged.

## Still limited, and why

- Unattended browser runs stay read-only unless the owner sets Full. No existing card covers a single click or keystroke there, so opening it would let a run pay or delete without one. Full, which the owner chooses, already shows no card.
- Skill learning and OCR runs have no tools. Unattended runs keep the native file and shell sandbox, which the cards do not cover.
- Views still use only read-only tools, and call bundled plugins or connected servers.
- Background plugin controls still ask on every call.

## Missing: a Jini change

JINI GAP: `classifyPersonalToolCall` decides cards from the tool name and `destructiveHint`. Names such as `withdraw_funds`, `wire_money`, `erase_all`, `create_message` or `submit_application` get no card. Before, such a tool needed a write grant; now it runs. A server that wrongly declares `readOnlyHint` with a harmless name can also feed a view, which shows no card.

## Checks

See the pull request.
