# Audit 30: state of the translations

- **Repo / base:** DoItForMe, `main` at `eef05dae` (2026-12-15).
- **Audited branch:** `origin/codex/translations-22`, tip `fe4e054c` "Add offline i18n workflow and initial 22-locale support" (2026-12-01 22:34).
- **Merge base:** `849ac9bf` "Merge full English and Spanish interface localization" (2026-12-01 21:52). `main` is **1,338 commits** ahead of that base.
- **Kind:** audit only. No source file was edited. The throwaway analysis script was deleted; every number below is reproducible from the git objects with the commands in §7.

## Verdict

1. **Do not rebase the branch as one unit.** Main rewrote `dictionaries.ts` and moved every renderer catalog into `features/*` / `packages/*`; 30 of the branch's 32 dictionary imports no longer resolve. A rebase ends in a hand-merge of the whole loader anyway.
2. **Re-create the work in small units, but keep the JSON catalogs as data.** Catalog entries are keyed by the English source text, not by file path, so most existing translations survive the file moves.
3. **Coverage is much lower than the branch's own report says.** `development/translate-2026-12-08.md` reported 22.8 % for the 20 added languages against the branch's own universe. Against main's current in-repo English strings the same languages cover **311 of 3,517 keys (8.8 %)**, and even Spanish covers 2,257 of 3,517 (64.2 %). Nothing here is ready to ship as "translated".

## 1. Evidence base and method

Facts checked in this checkout:

- Main has no translated catalogs: `apps/desktop/src/renderer/i18n/` contains only nine `.ts` files (`dictionaries.ts`, `index.ts`, `locales.ts`, `dialog-i18n.ts`, `recovery-i18n.ts`, `shell-chrome-i18n.ts`, `diagnostics.ts`, `numbers.ts`, `plugin-text.ts`). There is no `translations/` directory.
- Main ships **two** locales: `apps/desktop/src/renderer/i18n/locales.ts:4` (`{ en, es }`), and the persisted preference is restricted to them at `apps/desktop/src/contracts/app-data.ts:13` (`z.enum(['system', 'en', 'es'])`).
- The branch carries 21 locale directories (all except `en`, which is the source) under `apps/desktop/src/renderer/i18n/translations/<lang>/*-i18n.json`, the offline tooling in `apps/desktop/scripts/i18n/`, and `translated-catalogs.ts`/`plurals.ts`/`rtl.css` in the renderer i18n folder.
- Jini moved from `@jini-ai/ui` **0.7.4** at the merge base to **0.7.12** on main (`apps/desktop/package.json:115`).

Method:

- Main's English universe was collected by tokenizing every TS file that declares an `*Es`/`*En` catalog (43 files: 42 catalog files plus one indirection, including non-`-i18n` files such as `features/library-media/src/core/catalog.ts`, which holds `libraryEs`) plus all 22 `plugins/agent/*/plugin.json` i18n catalogs. Duplicate keys collapse.
- The branch's English universe is the union of keys in its `translations/es/*.json` catalogs (Spanish was its complete locale) plus the plugin-manifest catalogs, read from the git objects without checking the branch out.
- Coverage per language counts the **merged dictionary**: a key translated in any catalog counts once, which is how `translated-catalogs.ts` merges them.

Limits:

- `node_modules` is not installed in this checkout, so `@jini-ai/ui`'s English settings-dialog catalog (imported at `apps/desktop/src/renderer/i18n/dictionaries.ts:11`) could not be read. The 3,517-key denominator therefore excludes Jini-package strings, and the branch's `shared-settings-i18n` data cannot be validated against 0.7.12 (only against the 0.7.4 English it was seeded from).
- Catalog extraction is static. `apiKeysEs` uses computed keys (`[keyText.title]`); its English strings are counted through the `keyText` catalog instead, so the `apikeys` row in §3 must be read together with `keytext` (52 keys).

## 2. Findings (severity-ranked)

| # | Sev | Finding | Evidence |
| --- | --- | --- | --- |
| F1 | **S1** | The branch's loader no longer fits main: 30 of 32 imports in its `dictionaries.ts` do not resolve on main (29 moved/deleted renderer paths plus the branch-only `translated-catalogs.ts`). | Branch `apps/desktop/src/renderer/i18n/dictionaries.ts` imports `../pages/trash-i18n.ts`, `../audio/audio-i18n.ts`, `./shell-i18n.ts`, `../components/chat-i18n.ts`, … Main has these catalogs under `features/*/src/core/*` and `packages/contracts/src/i18n/*` (e.g. `features/admin/src/core/trash-i18n.ts`, `packages/contracts/src/i18n/shell-i18n.ts`). Only `@jini-ai/ui` and `./dialog-i18n.ts` still resolve. |
| F2 | **S1** | The branch's catalog loader cannot be statically evaluated by main's i18n guard, so `pnpm run i18n:check` cannot validate it. | Branch `translated-catalogs.ts:6` uses `import.meta.glob` and `:9-16` builds the dictionary in a `for` loop. Main's guard evaluator (`development/scripts/lib/guard-catalogs.mjs:127-177`) understands object literals, `mergeCatalogs`, `Map`, one `Object.fromEntries` shape and one `import.meta.glob` special case for `optional-plugin-locales.ts`; anything else throws at `guard-catalogs.mjs:179-181`. |
| F3 | **S1** | Making all 21 locales loadable would immediately fail the i18n guard, because it requires **every** assembled locale to contain **every** `t()` key. | `apps/desktop/scripts/i18n-check.mjs:70-72` loops over all assembled catalogs; `guard-catalogs.mjs:184-187` assembles them from `dictionaries.ts` and only requires `en` and `es` to exist. With 21 partially filled locales in `dictionaries.ts`, thousands of `i18n/missing-key` findings follow. |
| F4 | **S1** | The 20 added locales are ~9 % covered against main's English; landing the catalogs would ship a mostly-English UI under a translated label. | §4: 311 of 3,517 distinct English keys present for each of the 20 added languages; es is 2,257 of 3,517. |
| F5 | **S2** | `shared-settings-i18n.json` (257 keys per locale) was built against Jini 0.7.4 English; main uses 0.7.12. Its keys are unverifiable offline and may be stale at runtime. | Branch `catalogs.mjs:50` reads `node_modules/@jini-ai/ui/dist/features/i18n/dictionaries/settings-dialog.en.js`; `apps/desktop/package.json:115` pins 0.7.12. |
| F6 | **S2** | The locale preference plumbing is incomplete on main: even after `locales.ts` gains 22 locales, the stored value is rejected and the picker still shows only en/es. | `apps/desktop/src/contracts/app-data.ts:13`; `apps/desktop/src/renderer/components/SettingsMenu.tsx:72` hardcodes `['system', 'en', 'es']` (line 73 indexes `locales[code]`). |
| F7 | **S2** | The branch catalogs need machine cleanup before fill jobs: 195 obsolete entries per added language (219 for es) and many English-identical entries. | §4 columns "Obsolete" and "Identical". The branch already carries `apps/desktop/scripts/i18n/reviewed-identical.json` for the identical ones it accepted. |
| F8 | **S2** | The branch conflicts with files that other work owns or that main restructured: `package.json` scripts (npm-era base vs pnpm main), `styles.css` (owned by `claude/difm-host-base-layer` per project notes), `theme.css` font stack. | Branch diff of `package.json`, `apps/desktop/src/renderer/styles.css` (adds `@import './i18n/rtl.css';`), `theme.css` (font fallbacks). |
| F9 | **S3** | Drift inside existing catalogs is mostly additive, not destructive: 711 new English keys vs 26 removed/reworded. | §3. The 26 removed keys are listed in Appendix A. |
| F10 | **S3** | The branch's plural helper duplicates a convention main already uses locally; its two call sites moved. | Branch `plurals.ts:1-5` + `index.ts:23`; main already uses `Intl.PluralRules` in `features/messaging-notify/src/react/notifications/NotificationBell.tsx:105`. Branch `Trash.tsx` moved to `features/admin`; `PhoneRuns.tsx` moved out of `apps/desktop/src/renderer/pages/tasks/`. |
| F11 | **S3** | The RTL work is a separate concern from translation data and touches shared files. | Branch `rtl.css`, `SectionTabs.tsx` (direction-aware arrow keys), `styles.css` import; main has no RTL handling in DIFM's renderer code (`apps/desktop/src/renderer/main.tsx:28` only sets `lang` for sticky windows). |
| F12 | Info | Spanish also needs a fill job after porting: 1,260 English keys have no Spanish translation in the branch catalogs. | §4, es row. |

## 3. English source drift since the branch point

Universe: main 3,517 distinct in-repo English keys (from 43 TS files and 22 plugin manifests); branch 2,476 keys in 49 catalogs.

- **Common:** 2,257
- **Only on the branch:** 219 (194 of them are `shared-settings` keys; 25 are non-shared)
- **Only on main:** 1,260
- Of the 25 non-shared branch-only keys, 6 have a plausible reworded counterpart on main and 19 were removed outright (Appendix A). Since entries are keyed by English text, a reworded string always appears as one removed + one added key.

Per-catalog drift (only catalogs with changes; ids are the branch JSON names minus `-i18n`, main matches by the catalog variable name):

| Catalog | Branch keys | Main keys | Common | Removed | Added |
| --- | ---: | ---: | ---: | ---: | ---: |
| shared-settings (Jini, unverified) | 257 | n/a | 0 | 257 | 0 |
| schedules | 163 | 270 | 162 | 1 | 108 |
| chat | 82 | 172 | 81 | 1 | 91 |
| pdf | 137 | 201 | 127 | 10 | 74 |
| secrets | 22 | 88 | 22 | 0 | 66 |
| tasks | 101 | 159 | 98 | 3 | 61 |
| settings | 45 | 107 | 45 | 0 | 62 |
| slides | 83 | 128 | 83 | 0 | 45 |
| playground | 74 | 106 | 72 | 2 | 34 |
| plugins | 116 | 150 | 115 | 1 | 35 |
| shell | 163 | 190 | 159 | 4 | 31 |
| views | 240 | 265 | 239 | 1 | 26 |
| notifications | 24 | 46 | 24 | 0 | 22 |
| browser | 9 | 18 | 9 | 0 | 9 |
| dialog | 155 | 164 | 155 | 0 | 9 |
| office | 27 | 36 | 27 | 0 | 9 |
| library | 146 | 154 | 146 | 0 | 8 |
| integrations | 67 | 74 | 67 | 0 | 7 |
| workspace | 83 | 84 | 82 | 1 | 2 |
| gmail (plugin) | 6 | 9 | 6 | 0 | 3 |
| activity | 50 | 52 | 50 | 0 | 2 |
| audio | 31 | 33 | 31 | 0 | 2 |
| memory | 39 | 39 | 38 | 1 | 1 |
| meetings (plugin) | 10 | 10 | 9 | 1 | 1 |
| published-chat | 147 | 148 | 147 | 0 | 1 |
| trash | 42 | 43 | 42 | 0 | 1 |
| apply-to-jobs (plugin) | 24 | 25 | 24 | 0 | 1 |

Unchanged catalogs (branch = main): agent-plugins 34, messaging 29, notes 79, sheets 30, skills 33, task-runner 25, and 15 plugin catalogs (action-items, computer-use, discord, email, google-calendar, higgsfield, image-gen, security-guidance, signal, slack, telegram, video-gen, weather, web-search, whatsapp).

Totals over the matched catalogs, excluding shared-settings and the `apikeys`/`keytext` artifact: **2,397 common, 26 removed, 711 added**.

Catalogs that exist only on main (no branch file at all, 605 main-only keys): examples 105, recovery 10, shell-chrome 3, dashboard 27, memory-diagnostics 26, pdfs 49, learning 63, files 168, stickies 33, action-modes 86, calendar 24, meeting 60, and four plugin manifests (ainsep 2, browser-tab 1, computer-and-browser 3, difm-playbook 3).

## 4. Per-language state

All 21 branch locales, measured against main's 3,517 in-repo English keys. "Catalogs" = JSON catalogs + plugin manifests. "Present" = distinct English keys present in the merged catalogs. "Missing" = 3,517 − present. "Obsolete" = catalog keys no longer in main's English. "Identical" = translation text equals the English key (raw count; the branch's `reviewed-identical.json` suppresses the accepted ones). "Stale" = the branch's own source-hash check (`entry.source !== sha256(key)[:16]`), which is **0 everywhere**; 1 entry per added language and 147 Spanish entries have no source hash.

| Locale | Catalogs | Entries | Distinct | Present | Missing | Obsolete | Identical | Stale |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ar | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 17 | 0 |
| bn | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 17 | 0 |
| de | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 51 | 0 |
| es | 31+18 | 2,731 | 2,476 | 2,257 | 1,260 | 219 | 61 | 0 |
| fa | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 17 | 0 |
| fr | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 42 | 0 |
| hi | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 17 | 0 |
| hu | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 19 | 0 |
| id | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 36 | 0 |
| it | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 30 | 0 |
| ja | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 17 | 0 |
| ko | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 17 | 0 |
| pl | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 25 | 0 |
| pt-BR | 29+1 | 619 | 502 | 307 | 3,210 | 195 | 30 | 0 |
| ru | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 17 | 0 |
| th | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 17 | 0 |
| tr | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 23 | 0 |
| uk | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 17 | 0 |
| ur | 29+1 | 623 | 506 | 311 | 3,206 | 195 | 17 | 0 |
| zh-CN | 29+1 | 619 | 502 | 307 | 3,210 | 195 | 17 | 0 |
| zh-TW | 29+1 | 619 | 502 | 307 | 3,210 | 195 | 17 | 0 |

Notes:

- Plugin coverage is near zero for the added languages: `action-items` is the only plugin with any non-Spanish entry, and it has exactly **one** key ("Action Items") per language (4 keys in Spanish). Spanish has 18 plugin catalogs.
- The 20 added languages share one seed set: 17 have the same 506 translated keys and pt-BR/zh-CN/zh-TW have 502; they differ only in whether a translation is English-identical.
- 29 JSON catalogs exist for each added language (audio and browser are only in es). Everything else is missing.

## 5. Loader compatibility with main's `i18n/index.ts` and `locales.ts`

**`locales.ts`** - the branch replaces main's 2-locale object (`locales.ts:4`) with 22 locales in Tovu order. That is conceptually still the right shape (main's `resolveLocale` at `locales.ts:7-10` is unchanged on the branch). What is missing on main is everything that consumes it:

- `apps/desktop/src/contracts/app-data.ts:13` rejects any of the new codes when the setting is saved/read.
- `apps/desktop/src/renderer/components/SettingsMenu.tsx:72` hardcodes `['system', 'en', 'es']`, so the new languages would never be selectable even though `locales` has them.
- `resolveLocale` returns any stored preference as-is (`locales.ts:8`), so removing a locale later leaves an unknown code; the dictionary fallback covers rendering but not the picker.

**`index.ts`** - main's file (`index.ts:18-26`) and the branch's (`index.ts:1-28`) are compatible in spirit: the branch adds `plurals.ts` (`index.ts:3`) and a `plural` formatter (`index.ts:23`), and keeps `browserText`/`interpolate`/`number`/`date`/`list` unchanged. `plurals.ts` is a 5-line standalone file, so this part is portable. It is optional: main already calls `Intl.PluralRules` directly (`NotificationBell.tsx:105`).

**`dictionaries.ts`** - this is the real break (F1). Main's file (`dictionaries.ts:1-84`) imports catalogs from `@difm/*` workspace packages; the branch's imports 29 renderer paths that no longer exist plus `./translated-catalogs.ts`. A port must merge `translatedCatalogs` into main's assembly, not replace it.

**`translated-catalogs.ts`** - works at runtime under Vite (`import.meta.glob` at line 6, merge at 12-16), but it is opaque to main's guard (F2). It also seeds every locale from `SETTINGS_DIALOG_DICTIONARIES[locale]` (line 10); at 0.7.12 that object may only have en/es, in which case the spread is harmless (`{...undefined}`) but the shared-settings translations must come from the JSON files.

**Offline tooling** - `sourceCatalogs()` (`catalogs.mjs:48-55`) only walks `apps/desktop/src/renderer` and `plugins/agent`. On main that finds 7 TS catalogs (5 renderer `-i18n.ts` files + 2 plugin ones) plus the 22 plugin manifests, not the 42 TS catalog files that exist across `features/` and `packages/`. `paths.mjs:6` hardcodes the translations directory and `paths.mjs:7` the 22 locale codes. Running the branch audit against main would silently report high coverage because it would simply not see most catalogs - this must be fixed before any fill job.

**Package/scripts** - the branch's `package.json` is from the npm-era main: it chains `i18n:translate -- --check` into `i18n:check` and adds `i18n:translate` / `i18n:missing`. Main now runs `i18n:check` through `development/scripts/check-guards.mjs --i18n` (`package.json:17`), so the scripts must be re-added around main's version, not merged wholesale.

**Styles** - the branch adds `rtl.css` and imports it from `styles.css` (a file owned by `claude/difm-host-base-layer` per the project notes) and changes the font stacks in `theme.css`. Keep this out of the translation-data PRs.

## 6. Landing plan (small independent units)

Ordered; each unit is independently reviewable and testable. Sizes are rough.

1. **U1 (S) - locale plumbing, no catalogs.** Extend the `displaySettings.locale` enum (`app-data.ts:13`), keep the branch's `locales.ts` list, and replace the hardcoded array in `SettingsMenu.tsx:72` with `Object.keys(locales)`. Test: saving/reading each new code round-trips, `resolveLocale('de')` returns `de`, unknown codes fall back. This unit can land alone with no translation data.
2. **U2 (M) - catalog loading + guard policy.** Merge `translatedCatalogs` into main's `dictionaries.ts` in a shape `guard-catalogs.mjs` can evaluate (e.g. a generated `translated-catalogs.ts` with explicit per-locale object literals, or teach the guard the glob shape). Decide explicitly how partial locales pass `i18n-check.mjs:70-72`: only load complete locales, add per-locale coverage baselines, or keep the guard on en/es and add a separate completeness check. Add a guard negative fixture.
3. **U3 (M) - port the offline tooling.** Rewrite `catalogs.mjs`/`paths.mjs`/`plugins.mjs` to discover catalogs across `features/`, `packages/`, `apps/desktop`, `plugins/agent` and Jini's installed dictionaries, keyed by exported catalog name instead of file name. Add the `library`/`libraryEs` case. Output must reproduce the es row of §4 before anyone trusts it.
4. **U4 (S) - catalog hygiene.** Drop obsolete entries (195/language, 219 in es), refresh or drop identical entries, re-seed `shared-settings-i18n` from the installed 0.7.12 English and re-check it. No new translations.
5. **U5 (M) - Spanish fill job.** 1,260 missing keys; the biggest single win and it retires the "Spanish is complete" assumption.
6. **U6..U25 (S each) - one fill job per language**, 20 independent jobs: export packet → translate → import → check → land. They touch only their own `translations/<lang>/` files (and their plugin manifests once plugin coverage starts). Do not land a language that lowers the current coverage baseline.
7. **U26 (S, optional) - plural formatter.** Port `plurals.ts` + `useFormats().plural` and use it where `Intl.PluralRules` is duplicated today. Separate from translation data.
8. **U27 (M, separate, coordinate owner) - RTL.** `rtl.css`, the direction-aware `SectionTabs` keyboard handling, and the `styles.css` import. Blocked by the `claude/difm-host-base-layer` ownership of `styles.css`.

Rationale for re-create over rebase: the branch is one commit on a base 1,338 commits behind; its loader file is entirely superseded, its tooling walks directories that moved, and `package.json`/`styles.css` conflict with newer work. The only part that survives untouched is the translation JSON itself, which is exactly what a re-created branch wants to import as data.

## 7. Reproduction

```
git merge-base HEAD origin/codex/translations-22         # 849ac9bf
git rev-list --count 849ac9bf..HEAD                       # 1338
git ls-tree -r --name-only origin/codex/translations-22 \
  apps/desktop/src/renderer/i18n/translations | wc -l      # 611 JSON files
grep -rnE "export const [A-Za-z]+(Es|En)\b" --include=*.ts apps features packages plugins
git show origin/codex/translations-22:apps/desktop/src/renderer/i18n/dictionaries.ts
```

The per-key numbers were produced by tokenizing catalog object literals and comparing the branch's `translations/es` + plugin manifests with main's `*Es`/`*En` catalogs; the script was temporary and removed. The branch's own audit can be re-run after U3.

## Appendix A: branch keys removed or reworded on main (non-shared)

Matched catalogs with removals:

- schedules: "Remind me at (local time)"
- chat: "Open in Playground"
- pdf: "A new PDF with flattened fields and a signing certificate will be saved to your Library. The original PDF will be kept.", "Select the highlighted field to continue.", "Detect signature fields", "Review detected signature fields", "AcroForm widget", "PDF text", "(UTC)", "Signed copy with flattened fields and a signing certificate.", "Review the proposed fields and choose which to add.", "No new signature fields were detected."
- tasks: "Choose a markdown tracker up to 1 MiB.", "Import from markdown tracker", "Back to Inbox"
- playground: "Ask the assistant to chart your data. Use Open in Playground on the chart to save it here.", "Open in Playground"
- plugins: "Something went wrong."
- shell: "Inbox", "Tasks that need your attention.", "Review suggested tasks.", "Manage facts, preferences, and instructions shared across assistants."
- views: "Save a view from chat or create one here."
- workspace: "Automatic backups exclude saved secrets and run while Do It For Me is open."
- memory: "Accepted entries are available to assistant engines within their scope."
- meetings (plugin): "Turn a recording or transcript into a summary, decision records, and action items for review."

Likely reworded pairs (heuristic, word-overlap ≥ 0.5 with the same placeholders): 6 of the 25, e.g. "Review detected signature fields" → "Review detected signing fields", "No new signature fields were detected." → "No new signing fields were detected.", "Choose a markdown tracker up to 1 MiB." → "Choose a Markdown or CSV tracker up to 1 MiB.". The other 19 were removed outright.

## Appendix B: catalogs that exist only on main

Catalog ids with no branch file at all (total keys in that catalog in parentheses): examples (105), recovery (10), shell-chrome (3), dashboard (27), memory-diagnostics (26), pdfs (49), learning (63), files (168), stickies (33), action-modes (86), calendar (24), meeting (60), keyText (52), and plugin manifests ainsep (2), browser-tab (1), computer-and-browser (3), difm-playbook (3). 605 of their keys have no translation anywhere on the branch; together with the additions inside existing catalogs they make up the 1,260 untranslated keys.
