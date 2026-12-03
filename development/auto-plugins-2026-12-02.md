# Automatic Agent Plugin guidance: gates and hand-check (2026-12-02)

Branch `claude/auto-plugins`, on top of the WIP commit 1065fe2. origin/main had not moved (d7a79fa), so no merge was needed.

## What I ran
- `npm run build --workspace @difm/sortable-nav`, then `npm run gates` from the repo root. The first run hit 5 lint errors (size and complexity). I fixed them by extracting helpers. The second run passed: parity (341 routes, 0 errors), i18n, lint, typecheck and build. After the hand-check fixes I ran gates again, and they passed (exit 0).
- Browser mode: `npm run dev` with `DIFM_DEV_PORT=5217`, `DIFM_DEV_OPEN=0` and `DIFM_USER_DATA_DIR` set to a throwaway folder in the session scratchpad. Base URL `http://localhost:5217`.
- The browser was Playwright's bundled Chromium (Chrome for Testing 1228), headed, with a throwaway profile. I drove it over CDP with `playwright-core`. Every prompt below was sent for real through the app's assistant. The models were Codex CLI (GPT-6.2-Sol) and Claude Code (Opus 5.5).
- When I was done, I stopped the web host and Chromium by their exact PIDs.
- I ran no automated test suites.

## Results

| # | Check | Engine | Result | Bytes added | Notes |
|---|---|---|---|---|---|
| 1 | "hi" loads nothing | Codex | Pass (after fix) | 1,019 (catalog only) | Before the fix, the chat showed an "Agent Plugin Auto · full" row with `plugins: []`. See Fix 1. |
| 2 | "hi" loads nothing | Claude Code | Pass | catalog only | No tool row. |
| 3 | UI design: "Design a mobile onboarding screen for a habit tracker app" | Codex | Pass | 4,656 | ui-design, score 31 (design, screen, mobile, app, onboarding). The screen was built on the Design board. |
| 4 | Second design message in the same chat | Codex | Pass | 1,438 (catalog only) | ui-design was not sent again. State: `delivered: ["ui-design"]`. |
| 5 | UI design: "Design a landing page for a neighborhood bakery" | Claude Code | Pass | 4,900 | ui-design, score 19. |
| 6 | Second design message in the same chat ("redesign the hero…") | Claude Code | Pass | catalog only | No Agent Plugin row. |
| 7 | Image prompt: "…a picture of a cozy reading nook…" | Codex | Pass | 3,574 | image-prompting, score 19 (image, picture). |
| 8 | Image prompt: "…a lighthouse in a storm" | Claude Code | Pass | 3,574 | image-prompting. |
| 9 | Presentation: "Make a 3-slide presentation…" | Codex | Pass | 3,417 | presentation-design, score 19. A 3-slide deck was built. |
| 10 | Presentation | Claude Code | Pass | 3,417 | presentation-design. After Fix 3 the matched words show "slide, presentation". |
| 11 | Weather: "What's the weather forecast for Seattle this week?" (Weather plugin enabled) | Codex | Pass | 4,108 | weather (us-forecast skill through the first-skill fallback). The plugin's own tool approval then timed out because nobody answered it. Codex fell back to NWS. |
| 12 | Weather | Claude Code | Pass | 4,108 | Auto-load passed. The weather tool approval was declined because it went unanswered. That is separate from this feature. |
| 13 | Settings › How the AI can act → Ask first, design request | Claude Code | Pass | 6,760 (2 plugins) | The "Use Agent Plugin guidance?" card listed the matches. Confirm loaded them. |
| 14 | Ask first → Decline | Claude Code | Pass (with note) | 0 auto | No auto row, and the plugin was recorded as `excluded` for that chat. The model still read the skill on its own through the existing `plugin.readFile` (Activity). Ask covers only automatic injection. |
| 15 | Ask first → card left unanswered | Claude Code | Known issue | – | After 120 s the approval expires, and the reply shows "This approval expired." with Retry. The expiry is recorded as a decline (`excluded`). This is the existing approval-card behavior, not new to this feature. |
| 16 | Off, design request | Claude Code | Pass | 0 | No card and no row. |
| 17 | Docked side-panel assistant on To-dos, image prompt | Claude Code | Pass | 3,574 | Agent Plugin Auto row in the panel. |
| 18 | Capability backstop: "add one more frame that shows the opening hours" on a board (no ui-design words) | Claude Code | Pass | – | No turn-level row. The chat state then showed `delivered: ["ui-design"]` from `design.screen.add`'s `guidanceCapabilities`. |
| 19 | Bundled guidance plugins on a fresh profile | – | Pass | – | UI Design, Presentation Design and Image Prompting were enabled. Weather and other plugins with servers stayed off (`enabledByDefault` only applies to serverless plugins). |
| 20 | "hi" after a deck in the same chat | Claude Code | Pass | catalog only | No row. |

The bytes are the UTF-8 size of the text added to the system prompt (the `bytes` field in the tool row). They include the one-line catalog of the other enabled plugins (about 1 KB with 3 to 4 enabled). That catalog goes on every turn that has text, which matches Jini and Tovu.

## Fixes made during the hand-check
1. **A turn with only the catalog showed as a load.** When no plugin matches, Jini's `fullPrefix` is just the catalog. `pickVariant` now treats an offer with no `fullSections` as `catalog`. The chat row and the Activity entry now appear only when a plugin matched (`plugins/auto-plugin-runs.ts`).
2. **Presentation Design matched any "design" request.** Its `provides: ["presentation-design"]` scored the word "design" (capability ×6 + id ×5 = 11, above 0.6 × 15). So "Design a pricing page…" loaded it next to ui-design (6,760 bytes). The capabilities are now `["slides", "slide-decks"]`, and `deck.create` / `deck.add_slide` use `guidanceCapabilities: ['slides']`. After the change, the same request loads only ui-design (5,130 bytes), and decks still load presentation-design.
3. **Matched words in the row** now split words the way Jini's ranker does, so "3-slide" counts as "slide". Words Jini ignores ("page", "website") can still appear in the list without adding to the score. This is noted in the Jini requests.

## Not verified / notes
- One "Check Messages" tool call failed on most Codex and Claude turns, before and after these changes. It looks unrelated, but I did not look into it.
- Electron, packaging and the Chrome native host were not exercised. This was browser mode only.
- Load average was around 350 to 400 during the run. Page loads took up to 2 minutes, and one Chromium instance died and was relaunched.

## Still to do
- origin/main moved by 28 commits while the hand-check was running, after the pre-check fetch had shown no change. This branch is not merged with them yet. The coordinator should merge, re-run `npm run gates`, and re-check one design turn and "hi".
