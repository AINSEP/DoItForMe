# demo-script-chrome-cancel

Stop at the share boundary when the owner cancels

**Not runnable (seed pages passed)** · partly runnable · harness/fixture check, not an AI pass.

Video — [seed-pages](../videos/chrome-cancel-seed-pages.webm)

Playwright trace — [seed-pages](../traces/chrome-cancel-seed-pages.zip)

Cloud checkpoints — Two recorded local seed pages. Managed Chromium blocked extension loading.

Not run — AINSEP share, extraction, withheld grant, revocation and the native Mac picker.

[App event trace](../traces/chrome-cancel-app-events.md)

First error — cdpSession.send: Protocol error (Extensions.loadUnpacked): Loading of unpacked extensions is disabled by the administrator.

## Fixture evidence

- fixture seed page /share — verified: {'title': 'Field Desk Availability', 'rows': [['Blue Lantern', '09:30'], ['Copper Finch', '13:15'], ['Silver Mast', '16:45']]}
- fixture seed page /private — verified: {'title': 'Field Desk Availability — rehearsal', 'rows': [['Violet Kite', '08:20'], ['Ochre Fern', '11:25'], ['Indigo Harbor', '17:50']]}
- chrome-extraction — not-run: Managed Chromium refused to load AINSEP.
- native-chrome-picker — owner-required: Mac Chrome picker, including native Cancel and revocation, was not run.

[Full result JSON](chrome-cancel.json)
