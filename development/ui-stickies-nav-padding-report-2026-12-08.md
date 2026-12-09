# Stickies sidebar and Files padding

Branch `codex/ui-stickies-nav-padding`, starting commit `1128b6321fbb`, guard base `70849242`.

| Area | Before | After |
| --- | --- | --- |
| Tasks sidebar | All Tasks and To-dos. Opening the Stickies tab left All Tasks highlighted. | Stickies sits after To-dos and opens `#/tasks?panel=stickies`. Only Stickies is current while the tab is active. Switching back to Tasks makes All Tasks current again. |
| Folders | The drop hint and results container were flush to the workspace edge. | Both edges of the drop hint and empty state are inset 16 px, aligned to the title, search and footer. The populated list uses the same inset without doubling the existing left text gutter. |
| Other Files surfaces | Viewer already used a tokenized notice and preview inset. Library and Media shared the regular page inset. | Confirmed the Viewer notice is inset 16 px and the Media and Library title, drop hint and empty state all align (40 px at 1440, about 34.8 px at 1160). No padding changes needed there. |

The sidebar item uses the existing preference controls and a stroked note icon. The app dictionaries cover English and Spanish, reusing the existing Spanish translation for Stickies. No Jini packages, guard baselines, or coverage allowances changed.

## Verification

- `DIFM_GUARD_BASE=70849242 pnpm run gates` — passed (including route parity, builds, strict guards and playbook fixtures).
- `pnpm run guards:fixtures` — passed.
- `pnpm test` — 60 passed, 0 failed (7 regression assertions and 53 desktop unit/integration tests).
- `DIFM_GUARD_BASE=70849242 node --disable-warning=ExperimentalWarning development/tool-coverage/run.mjs` after the web build — 424 of 424 executable tools covered, 0 grandfathered, 0 failures. The runner separately reported 1 of 85 demo capability claims without an available alternative (Chrome share snapshot).
- The agent-tool browser fixture confirmed `navigation.list` advertises Stickies, `navigation.open({ page: 'stickies' })` and `task.open({ panel: 'stickies' })` open the same tab, and `page.context` and `get_page_context` report it. The sidebar fixture confirmed reorder and hide/show.
- Browser-mode render checks used the project's headless tool-coverage fixture on a disposable profile at 1440×900 and 1160×900, in light and dark. They clicked both sidebar and task-tab controls and measured all Files surfaces above. The fixture used the Cloud Chromium fallback because the Playwright bundled Chromium download returned HTTP 403. These are automated captures, not the requested hand-check in bundled Chromium.
- Remaining verification: an authenticated in-app AI reply to the literal “open my stickies” prompt was not confirmed in Cloud. The fixture verified the agent commands and their live renderer readback, not natural-language engine behavior. No evals, journeys, or demo-script cases were run.

## Browser captures

### 1440 px · light

![Stickies active, 1440 light](ui-stickies-nav-padding-screenshots-2026-12-08/stickies-1440-light.jpg)
![Folders inset, 1440 light](ui-stickies-nav-padding-screenshots-2026-12-08/folders-1440-light.jpg)

### 1440 px · dark

![Stickies active, 1440 dark](ui-stickies-nav-padding-screenshots-2026-12-08/stickies-1440-dark.jpg)
![Folders inset, 1440 dark](ui-stickies-nav-padding-screenshots-2026-12-08/folders-1440-dark.jpg)

### 1160 px · light

![Stickies active, 1160 light](ui-stickies-nav-padding-screenshots-2026-12-08/stickies-1160-light.jpg)
![Folders inset, 1160 light](ui-stickies-nav-padding-screenshots-2026-12-08/folders-1160-light.jpg)

### 1160 px · dark

![Stickies active, 1160 dark](ui-stickies-nav-padding-screenshots-2026-12-08/stickies-1160-dark.jpg)
![Folders inset, 1160 dark](ui-stickies-nav-padding-screenshots-2026-12-08/folders-1160-dark.jpg)
