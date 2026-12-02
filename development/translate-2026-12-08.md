# translate — 2026-12-08

**Incomplete. Do not merge or push to main.** The 22-language picker, offline workflow and initial translations are implemented, but the requested complete translation is unfinished. The full gate fails on missing translations. No merge or push was performed.

Read AGENTS.md, the translation job and the port guide. `/Users/la/Documents/Tovu` does not exist here; the exact locale list and labels were read from `/Users/la/Programming/Tovu/packages/contracts/src/admin-locales.ts`. Tovu was only read, never modified or executed. Graph MCP tools were unavailable, so discovery used source searches.

## Changes

- All 22 native language labels in Tovu order, plus System, using the existing Settings cards, preference storage, validation and provider.
- Feature/locale JSON catalogs, seeded from existing English-keyed Spanish copy and matching shared Tovu/Jini translations, plus manually authored core-screen messages. No translation API was called. Existing Spanish catalogs remain available.
- `npm run i18n:translate`: offline glossary-bearing work packets, reviewed import, English source hashes, missing/stale/blank/obsolete/placeholder and unreviewed English-identical checks. Imports validate the whole packet before writing. `npm run i18n:missing` reports coverage; `i18n:check` runs the strict audit in gates. See `development/i18n-glossary.md` for commands.
- Plugin source hashes and import support keep descriptor translations in the owning plugin. Action Items has its initial additional locale entries; other plugin translations remain largely unfinished.
- Logical layout properties, directional icons, font fallbacks, RTL tab keyboard navigation and LTR credential values/masks. Added Intl.PluralRules support used by Trash and selected-locale formatting for phone-run dates.

## Verification

| Check | Result | Evidence |
| --- | --- | --- |
| `npm install` | PASS | Dependencies installed; no lockfile or Jini version changes. |
| `npm run gates` | **FAIL** | Parity passed: 328 routes/IPC actions, zero classification errors. Strict i18n audit fails on missing translations. |
| Standalone ESLint | PASS | Desktop src, scripts and Vite config. |
| Standalone TypeScript | PASS | main, web, preload, renderer and scripts configurations. |
| `npm --prefix apps/desktop run build:renderer` | PASS | Production renderer built; chunk-size warnings remain. |
| Offline export/import | PASS | German missing-work export; valid import; stale source and malformed placeholder imports rejected. |
| Browser functional checks, all 22 locales | PASS | 242 checks; zero page errors. Settings/persistence/reload, Chat draft, task list/board/create/edit/conditional fields, Trash audit/select/restore, API-key tabs/fields/show-hide/targets/save/replace/removal confirmation. Fake data only; no agent runs. |
| API-key deletion persistence, all 22 | PASS | Separate follow-up waited for confirmation closure, reopened inventory and verified absence of the removed fake credential. |
| RTL visual/keyboard follow-up | PASS | ar/fa/ur root direction, sidebar position, forms, dialogs, directional keyboard navigation and LTR masked credentials. |
| Hot-switch follow-up | PASS | th → ur → bn → ar → en; unique sidebar groups and no console errors after correcting label collisions. |
| Complete translation / absence of English fallback | **FAIL** | English remains visible in new locales, including API form guidance and plugin task names. |
| Every other feature/modal and native Electron dialogs | NOT COMPLETE | Browser scope covered the requested core surfaces; broader feature content and visual review remain. Native dialog translation currently supports Spanish only. |

No automated test suite, test runner, vitest, Playwright test runner or e2e suite was run. Browser driving used throwaway scripts with playwright-core and its bundled Chromium headless shell, never Google Chrome.app. Server: `http://localhost:5194/`; isolated data: `/tmp/difm-translate-data.Q3Wo2v`. The server was stopped by exact PID 75282. Automatic review rejected temporary-directory cleanup because rm -f style commands are prohibited; the throwaway directory remains. Port 5176 and the owner's userData were not used. No keychain/safeStorage changes, Jini edits, new app actions, engine runs or real provider logins.

Screenshots and hand-check evidence are outside the repository at `/Users/la/Programming/DoItForMe-research/translate-2026-12-08/`: `ar-switch-final.png`, `ur-switch-final.png`, `hi-settings.png`, `ja-task-form.png`, `ar-keys-final.png`, `fa-keys-final.png`, `ur-keys-final.png`, `results.json`, `removal-results.json`, `switch-results.json`. They show fake data and also expose the remaining English fallback.

## Coverage

49 source catalogs, 2,476 distinct English keys, 2,731 catalog entries per locale. Shared keys occurring in several feature catalogs are counted per catalog. Coverage counts validated entries, not native-speaker approval. English is the source/fallback; Spanish is complete. The 20 additional languages are incomplete.

| Locale | Valid entries | Coverage | Missing | Stale / placeholder / glossary / identical / obsolete |
| --- | ---: | ---: | ---: | --- |
| en | 2731/2731 | 100.0% (source) | 0 | — |
| es | 2731/2731 | 100.0% | 0 | 0 / 0 / 0 / 0 / 0 |
| id | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |
| de | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |
| zh-CN | 619/2731 | 22.7% | 2112 | 0 / 0 / 0 / 0 / 0 |
| zh-TW | 619/2731 | 22.7% | 2112 | 0 / 0 / 0 / 0 / 0 |
| pt-BR | 619/2731 | 22.7% | 2112 | 0 / 0 / 0 / 0 / 0 |
| ru | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |
| fa | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |
| ar | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |
| ja | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |
| ko | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |
| pl | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |
| hu | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |
| fr | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |
| uk | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |
| tr | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |
| th | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |
| it | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |
| hi | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |
| ur | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |
| bn | 623/2731 | 22.8% | 2108 | 0 / 0 / 0 / 0 / 0 |

**Remaining:** 42,172 missing catalog/locale entries across the 20 added languages. Finish app and plugin translations, review terminology and plurals, extend native dialog localization, and complete the broader visual review. Then run gates and the browser hand-check; only after both pass, fetch origin, merge origin/main, rerun gates, and push HEAD:main without force as authorized.

## Jini finding

The published Sidebar derives React section keys from translated group labels. Identical translations of Work and Tasks caused stale mixed-language sidebar rows during switching in Thai, Urdu and Bengali. DIFM now uses distinct natural group labels in those locales. A reusable Jini improvement would accept stable group IDs independent of display text. Jini was not edited.
