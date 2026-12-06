# HTML slides refresh

Ported the HTML-slide snapshot from `origin/old/html-slides` (`8062603d`) onto `codex/html-slides-local`, using the current Slides editor, command registry, and Library export flow.

- `deck.create`, `deck.add_slide`, and `deck.update_slide` now take a 960×540 static HTML layout alongside the existing layouts. `deck.get` reads the HTML, notes, source line, section, and deck style. Revision checks, stable slide IDs, and undo still apply.
- Shared style tokens, header/footer placeholders, active section highlighting, and Library images render in the editor, filmstrip, chat preview, and presenter. `deck.set_style`, `deck.duplicate_slide`, `deck.move_to`, and `deck.present` expose the same outcomes to chat. The agent gets the published `slide-design` guidance on authoring commands and can read the actual render with `deck.capture`, including saved markup.
- `deck.export` uses Electron's isolated Chromium renderer for HTML decks. PDF uses Chromium printing with vector text and one 960×540 pt page per slide. PNG exports one selected slide at 2×. PPTX uses a full-bleed 2× image per HTML slide and carries speaker notes. HTML slide elements are not editable individually in PowerPoint. Structured-only decks retain the existing PDF and editable PPTX path and can export a single-slide PNG.
- Browser mode can render the editor without additional setup. Capture and HTML export use the existing Playwright dependency with an already-installed Chromium executable, optionally set with `DIFM_CHROMIUM_PATH`. No package dependencies changed.

## What was replaced or left out

- The unpublished `slides.html.*`, `slides.style.set`, `slides.slide.arrange`, and `slides.export` commands were folded into `deck.*` instead of maintaining a second registry surface. A style-only create keeps a starter slide rather than creating an empty deck.
- The existing presenter now handles both layouts with presenter notes, a timer and an audience view. This drops reveal.js, its scripted frame and CSP exceptions, and the custom headless Chromium launcher. Per-slide render isolation avoids one slide's CSS affecting another in an export.
- The old screenshots and handoff's personal deck recreation were not ported. No real documents or screenshots were added.

## Verification

- `npm ci` succeeded. On the clean checkout the root parity gate ran before workspace packages had emitted their `dist` files. Built them with `npm run prebuild:main --workspace difm-desktop` before rerunning the gates.
- `npm run gates` passed parity (595 classified routes and IPC actions, zero errors), i18n, desktop lint and typechecks, and the production build. The process received SIGTERM while the final playbook check was running. Reran that check alone with `npm run playbook:check` and it passed (538 fixture names). `git diff --cached --check` passed.
- Local scope excludes evals, journeys, automated test suites, browser hand-checks and browser downloads. Agent authoring quality, actual presentation/markup interactions, and the exported files have not been hand-verified in Electron or browser mode.
