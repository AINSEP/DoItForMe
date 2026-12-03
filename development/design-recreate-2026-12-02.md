# Design canvas: recreating the owner's two app designs, 2026-12-02

Branch `claude/design-recreate` (from main 7aa2119). Screenshots are in `development/design-recreate-2026-12-02/`.

## What I ran
- `npm ci`, `npm run build --workspace @difm/sortable-nav`, `npm run gates` (twice; see Gates).
- Browser mode: `npm run dev` with `DIFM_DEV_PORT=5211` and `DIFM_USER_DATA_DIR` set to a throwaway folder in the session scratchpad. I restarted it twice (by exact PID) to load fixes to main.
- I drove the app with playwright-core and the bundled Chromium 1228, in a headed window. Scripts were in the scratchpad (`designrec/hc/*.mjs`).
- I did not run any automated test suites.

## Part A: canvas fixes (commit 8412adf + report commit)

| Issue | Fix | Check | Result |
|---|---|---|---|
| 1. Restore a design board from Trash | No code change was needed | Created a board, moved it to Trash, restored it from the Trash page ("Restored 1 item."). The tile came back on the Design page (restore-1-trash.png, restore-2-after.png, restore-3-list.png) | Pass. The board I checked was empty; screens are not touched by a Trash move |
| 2. Desktop/phone frames cut off at 900/852 px | The thumbnail capture measures the page height at the device viewport and captures the full page. The height is saved per screen (`content_height`, clamped to phone 2600, tablet 3600, desktop 6000). Board frames grow to that height. When a row grows, everything below it moves down by the row's growth and arrows bound to screens are redrawn (`grow.ts`). `design.screen.capture` gives the assistant tall pages in viewport-sized parts. The guidance says frames grow and explains how to pin a bottom bar (`sticky bottom-0` in a flex column). Markup stays on the first viewport | All 12 Omakase screens were measured at 959–1438 px and shown in full (omakase-board.png, omakase-screens.jpg) | Pass |
| 3. Agent navigation moved every window | Board create and open now emit an AG-UI `difm.open-page` event on the chat turn, so only the window whose assistant ran the request opens the board. An agent with no window (an outside MCP client) still uses the app-wide navigation. Page switches (`open-page`, workspace section) are no longer replayed to a window that attaches to a running chat later. Before this, opening the dock in another window during a run switched that window too | Each run had a second window on `#/inbox`. It stayed on `#/inbox` while the first window opened the board (all 4 runs) | Pass |
| 4. CSP error for html2canvas `<base>` | The capture frame skips inserting `<base>` elements (screens have no relative URLs) | Opened a board, forced a re-capture: 0 console errors (both boards) | Pass |
| Found here: `design.screen.update` always failed when a field was left out | Fields left out arrived as `undefined` and were bound to SQLite ("Provided value cannot be bound"). They now keep the stored value | Title-only and html-only updates through the bridge both work. Claude Code's 3 follow-up updates were applied (rev 1→2/3→4) | Pass |

## Part B: recreating the boards through the Design page assistant

Both boards were built only through `design.*` commands, from the Design page's assistant dock.

| Step | Engine | Result | Evidence |
|---|---|---|---|
| Omakase, 12 dark phone screens | Claude Code (Opus 5.5) | Pass. My first run was stopped by mistake after 3 screens (see Notes). A second chat built screens 4–12 in 598 s, matching the existing ones. Two rows of 6, flow arrows (book → menu → pairing; delivery → box → detail → cart; journal → story → chef profile), 2 notes | omakase-board.png, omakase-screens.jpg |
| Omakase markup → revision: "Confirm booking gold" | Claude Code | Pass, 59 s. The button is gold with near-black text | omakase-gold-markup-drawn.png, omakase-screens.jpg |
| Omakase follow-up: fix the 3 issues the AI found (its updates had failed on the bug above) | Claude Code | Pass, 230 s. Sake Pairing, Box Detail and Chef Profile were updated | omakase-screens.jpg |
| Matcha, 4 light phone screens | Codex (GPT-6.2 Sol) | Pass, 273 s. 4 screens, 3 arrows, 2 notes. 1 failed tool (`check_messages`, the known Jini relay issue) | matcha-board.png |
| Matcha markup → revision: box the Gift tab, "add a Gift card screen" | Codex | Pass, 190 s. A new Gift card screen and a "Tap Gift" arrow. 2 failed tools (the same `check_messages`) | matcha-gift-markup-drawn.png, matcha-board.png, matcha-screens.jpg |

Photos: the image-gen plugin needs a DeepInfra or OpenAI key, and none is configured in the throwaway profile. So both prompts asked for CSS gradients and inline SVG instead. No real photography was used.

## Honest verdict
- **Omakase: close to the brief and beautiful.** It has the near-black palette, white serif headings, small grey meta text, white pill buttons pinned at the bottom, yen prices, a tab bar on the browse screens, and every requested string (dates, times, guests, ¥52,000, the course list, the sake names, ¥9,800 / ¥6,400 / ¥7,200, ¥23,600, the pull quote, 18 / 2 / 12 stats, the "Late Autumn" grid). The type, rhythm and consistency look like a real product. The biggest gap is photography: the food is clean vector nigiri, tuna blocks and gradients, not moody photos. The chef portraits are silhouettes, and the seat map is simple. Next to real food photography it reads as a polished illustrated version.
- **Matcha: very close and beautiful.** The pink header band, cream cards, dark green accent, rounded search, the 5 bottom tabs with the right active tab, the $7.20 Iced Matcha Latte card, the "Matcha of the week" banner, the 00:30 progress-ring timer and the numbered steps all match. The illustrations are charming and consistent. Gaps: the drinks are illustrations, not photos. Codex laid the screens out loosely rather than in a strict row. The Gift card screen went left of Menu, not next to Saved as asked, and it has no tab bar.

## Notes
- My mistake: I started the two runs in parallel. The runtime choice is shared, so the "Codex" run started on Claude Code. When I stopped it from a second window, the dock showed the latest chat (Omakase) and I stopped that one instead. This is also how I found the replayed navigation (issue 3, second half). I fixed that, restarted, and re-ran the runs one at a time.
- In one markup attempt the composer was still empty 2.5 s after Send, so nothing was sent. A retry worked. This was probably my script's timing; I did not dig further.

## Open issues
1. No real photography without an image-gen key. With a DeepInfra or OpenAI key, the assistant could generate photos into the Library and place them with `design.image.place`.
2. Markup works on the first device viewport only. The lower part of a tall screen cannot be marked up yet. It would need a scrollable stage in the markup dialog that keeps the annotation coordinates right.
3. A grown row pushes everything below it down by the full growth. If screens in a row are not top-aligned to the pixel, a growth can push content further than needed. Shrinking screens do not pull content back up.
4. `check_messages` still fails for Codex (Jini request already filed).
5. Long diagonal arrows between rows (Box Menu → Box Detail) cross other screens. The arrow routing is straight edge to edge.
