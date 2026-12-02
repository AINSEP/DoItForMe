# Tovu i18n port guide

References use `T/` for `/Users/la/Programming/Tovu` and `J/` for the supplied `serial-J12` Jini checkout.

**Release verification limit:** Jini source manifests say `0.7.4`, but Tovu’s installed `core` and `ui` are `0.7.3-next.3`; its nested admin package is `0.7.3-next.4`. Therefore, the installed artifacts establish earlier availability, **not exact published `0.7.4` contents**. No symbol below is proven unpublished-only. (`J/packages/core/package.json:3`; `J/packages/ui/package.json:3`; `T/node_modules/@jini-ai/core/package.json:3`; `T/node_modules/@jini-ai/ui/package.json:3`; `T/apps/admin/node_modules/@jini-ai/admin/package.json:3`)

## 1. End to end

- **Layout:** feature entrypoints conventionally use `*-i18n.ts`/`.tsx`. Larger dictionaries split into locale groups, then combine in an entrypoint—for example `pages-i18n.locales-a` through `-d`. Many Tovu feature files now simply bind Jini factories to host copy. (`T/apps/admin/src/lib/__tests__/untranslated-copy.unit.test.ts:37`; `J/packages/admin/src/pages/pages-i18n.ts:3`; `J/packages/admin/src/pages/pages-i18n.ts:31`; `T/apps/admin/src/features/posts/posts-i18n.ts:8`)
- **Keys:** flat `locale → English source text → translation`. Exact spelling, punctuation and placeholders identify a message; rewording creates a different key. English usually needs no dictionary. Jini UI additionally has an explicit English dictionary, including semantic exceptions such as `notifications.sound.*`. (`J/packages/core/src/text/dictionary-translator.ts:1`; `J/packages/core/src/text/descriptor-i18n.ts:5`; `J/packages/ui/src/features/i18n/dictionaries/settings-dialog.en.ts:16`)
- **Feature translator:** `createDictionaryTranslator({ featureDictionary }, { commonDictionary })` returns `t({ locale, key })`. Lookup order is **feature locale → common locale → original key**. It neither interpolates values nor performs regional-language fallback. Its `.dictionary` exposes the feature data for audits. (`J/packages/core/src/text/dictionary-translator.ts:8`; `J/packages/core/src/text/dictionary-translator.ts:23`)
- **React provider:** `I18nProvider` supplies `{ locale, setLocale, t }`; `useT()` returns `t(key, vars?)`. Lookup order is **active dictionary → fallback dictionary, normally English → key**, followed by `{name}` interpolation. Missing variables remain visible. Without a provider, hooks use English passthrough. (`J/packages/ui/src/features/i18n/context.tsx:123`; `J/packages/ui/src/features/i18n/context.hooks.ts:49`; `J/packages/ui/src/features/i18n/context.hooks.ts:63`)
- **Generic locale detection:** explicit `initialLocale` wins; otherwise a supported persisted choice wins over system detection, then fallback. System matching tries case-insensitive exact match, Chinese script/region handling, then the first supported base-language match. Server-side detection returns fallback. Persistence is an injected synchronous `LocalePersistencePort`; omitting it means session-only state. (`J/packages/ui/src/features/i18n/context.hooks.ts:21`; `J/packages/ui/src/features/i18n/locale.ts:47`; `J/packages/ui/src/features/i18n/locale.ts:91`; `J/packages/ui/src/features/i18n/locale.ts:120`)
- **Tovu’s actual admin policy:** locale comes from the user-scoped `core.language.locale` settings ledger, defaulting to `en`; Settings supplies it explicitly, bypassing browser detection. Same-tab saves and server refresh events invalidate the shared locale query. Because `initialLocale` is mount-only, a bridge calls `setLocale` after settings change. (`J/packages/admin/src/core/settings-tab-preferences.ts:78`; `T/apps/admin/src/lib/settings-tabs.ts:55`; `T/apps/admin/src/hooks/admin-locale-dependencies.hooks.ts:32`; `J/packages/admin/src/shell/hooks/use-admin-locale.hooks.ts:43`; `J/packages/admin/src/screens/settings/SettingsUi.tsx:198`; `T/apps/admin/src/integrations/jini-admin/settings-locale-sync.hooks.ts:11`)
- **Pluralization:** no CLDR/`Intl.PluralRules` mechanism in the shared helper: `pickPlural` chooses `one` only for `count === 1`, otherwise `other`. Interpolation and node-placeholder splitting are separate utilities. (`J/packages/core/src/text/template-i18n.ts:3`; `J/packages/core/src/text/template-i18n.ts:16`; `J/packages/core/src/text/template-i18n.ts:33`)
- **RTL:** the provider defaults to exact locale codes `ar`, `fa`, `he`, `ur` and updates `<html lang dir>`. Tovu delegates document ownership to `useAdminDocumentLocale`, which also recognizes regional tags; nested providers disable document synchronization. (`J/packages/ui/src/features/i18n/context.tsx:33`; `J/packages/ui/src/features/i18n/context.hooks.ts:34`; `J/packages/admin/src/shell/hooks/use-admin-document-locale.hooks.ts:9`; `T/apps/admin/src/App.tsx:606`; `J/packages/admin/src/screens/settings/SettingsUi.tsx:202`)
- **Dates/numbers:** formatting is caller-owned. Some screens use `Intl.DateTimeFormat(locale, …)` and `Intl.NumberFormat(locale, …)`. Shared `formatTimestamp` deliberately produces fixed `YYYY-MM-DD HH:MM`, optionally converted into a viewer timezone; relative minutes use translated singular/other templates. (`J/packages/admin/src/media/rules.ts:173`; `T/apps/admin/src/components/AssistantDock/chat-cleanup-copy.ts:38`; `J/packages/core/src/text/format-timestamp.ts:9`; `J/packages/core/src/text/format-timestamp.ts:40`; `J/packages/core/src/text/format-timestamp.ts:50`)

## 2. Reusable `@jini-ai` exports

“Unverified” below means exact published `0.7.4` was unavailable; the cited installed prerelease already exports the symbols.

| Package | Export subpath | Symbols | Published `0.7.4` / installed evidence |
|---|---|---|---|
| `@jini-ai/ui` | `.` | `I18nProvider`, `useI18n`, `useT`, detection helpers and persistence types | Unverified; present in `.3`. `T/node_modules/@jini-ai/ui/package.json:118`; `T/node_modules/@jini-ai/ui/dist/index.d.ts:44`; `T/node_modules/@jini-ai/ui/dist/features/i18n/index.d.ts:4` |
| `@jini-ai/ui` | `.` | `SETTINGS_DIALOG_DICTIONARIES`, English/Spanish dictionaries | Unverified; present in `.3`. `T/node_modules/@jini-ai/ui/dist/features/i18n/index.d.ts:6` |
| `@jini-ai/ui` | `.` | `LanguageMenu`, `LanguageTab`, `LocaleOption` | Unverified; present in `.3`. `T/node_modules/@jini-ai/ui/dist/index.d.ts:60`; `T/node_modules/@jini-ai/ui/dist/index.d.ts:120`; `T/node_modules/@jini-ai/ui/dist/features/language/index.d.ts:1` |
| `@jini-ai/core` | `./text` | `createDictionaryTranslator`, `LocaleDictionary`, `Translate`, `DictionaryTranslator` | Unverified; present in `.3`. `T/node_modules/@jini-ai/core/package.json:531`; `T/node_modules/@jini-ai/core/dist/text/index.d.ts:10` |
| `@jini-ai/core` | `./text` | `interpolate`, `splitOnPlaceholders`, `pickPlural`, `localeEntry`, `mergeLocaleOverlays`, timestamp helpers | Unverified; present in `.3`. `T/node_modules/@jini-ai/core/dist/text/index.d.ts:12` |
| `@jini-ai/core` | `./text` | `DescriptorI18n`, `parseDescriptorI18n` | Unverified; present in `.3`. `T/node_modules/@jini-ai/core/dist/text/index.d.ts:6` |
| `@jini-ai/core` | `./settings` | **Another** `SETTINGS_DIALOG_DICTIONARIES`, `translateSettingsDialog` | Unverified; present in `.3`. `T/node_modules/@jini-ai/core/dist/settings/index.d.ts:42` |
| `@jini-ai/core` | `./operator-locale` | `resolveOperatorLocale` | Unverified; present in `.3`. `T/node_modules/@jini-ai/core/package.json:501`; `T/node_modules/@jini-ai/core/dist/operator-locale.d.ts:22` |
| `@jini-ai/admin` | `./core/i18n-common`, `./shell/lib/i18n-common` | `ADMIN_COMMON_I18N`, `createCommonDictionary` | Unverified; present in nested `.4`. `T/apps/admin/node_modules/@jini-ai/admin/dist/core/i18n-common.d.ts:1`; `T/apps/admin/node_modules/@jini-ai/admin/dist/shell/lib/i18n-common.d.ts:13` |
| `@jini-ai/admin` | `./shell/lib/descriptor-i18n` | `descriptorText`, `localizePublishTargets`, `localizeSourceControlProviders` | Unverified; present in nested `.4`. `T/apps/admin/node_modules/@jini-ai/admin/package.json:1948`; `T/apps/admin/node_modules/@jini-ai/admin/dist/shell/lib/descriptor-i18n.d.ts:19` |
| `@jini-ai/admin` | `./shell/hooks/use-admin-locale.hooks`, `./shell/hooks/use-admin-document-locale.hooks` | `useAdminLocale`, `useAdminDocumentLocale` | Unverified; present in nested `.4`. `T/apps/admin/node_modules/@jini-ai/admin/package.json:2093`; `T/apps/admin/node_modules/@jini-ai/admin/package.json:2103` |

- **Do not confuse the two settings dictionaries:** UI’s bundle includes English and component copy; core’s bundle contains settings-domain chrome, omits English and falls back to the key. Alias imports if using both. (`J/packages/ui/src/features/i18n/dictionaries/index.ts:85`; `J/packages/core/src/settings/dictionaries/index.ts:13`; `J/packages/core/src/settings/dictionaries/index.ts:68`)
- **Picker components are already generic:** both take host-supplied locales and callbacks. The grid itself is Jini `LanguageTab`; Tovu’s `SettingsUi.tsx` supplies bindings and `ADMIN_LOCALES`. (`J/packages/ui/src/react/components/LanguageMenu.tsx:17`; `J/packages/ui/src/features/language/react/components/LanguageTab.tsx:6`; `T/apps/admin/src/features/settings/SettingsUi.tsx:157`; `T/apps/admin/src/features/settings/SettingsUi.tsx:204`)
- **Tovu-only:** the offered locale list, branded/common overlays, app-specific dictionaries, API/settings adapters and composition bindings. Other hosts should own equivalents. (`T/packages/contracts/src/admin-locales.ts:6`; `T/apps/admin/src/lib/i18n-common.ts:39`; `T/apps/admin/src/app-i18n.ts:296`; `T/apps/admin/src/lib/ledger-slice.ts:11`)
- **Descriptor scope:** `parseDescriptorI18n` validates bounded locale/string maps; `descriptorText` resolves exact locale → base language → English. These support plugin-provided deployment/source-control descriptors; they do not automatically translate arbitrary `plugin.json` descriptions. (`J/packages/core/src/text/descriptor-i18n.ts:20`; `J/packages/admin/src/shell/lib/descriptor-i18n.ts:21`; `J/packages/devops/src/deploy/target-descriptors.ts:65`; `J/packages/agent-plugins/src/manifest.ts:26`)

## 3. How translations are produced and checked today

- **Production workflow:** committed dictionary data, with documented agent tasks adding locale blocks while preserving existing translations and terminology. I found no dedicated translation-generation/delta command, glossary or pinned translation model in the inspected scripts/manifests; the expansion brief specifies writing quality, not a model ID. (`T/ADS-memory/reports/cloud-runs/briefs/i18n-expansion-group-1-content-a.md:15`; same file`:31`; same file`:59`; `T/package.json:21`; `T/development/scripts/hygiene-audit.mjs:16`)
- **Checks exist:** UI dictionaries have English-key parity and nonempty-value checks. Placeholder checks exist in selected suites—for shared admin copy, security messages and desktop copy—rather than one universal validator. (`J/packages/ui/src/features/i18n/__tests__/dictionaries.test.tsx:33`; `J/packages/admin/src/core/__tests__/i18n-common.test.ts:71`; `J/packages/admin/src/security/__tests__/security-i18n.unit.test.ts:28`; `T/apps/desktop/src/desktop-i18n.boundaries.test.ts:48`)
- **Untranslated-copy test:** eagerly loads admin `*-i18n` modules plus selected explicit Jini imports; recognizes exported dictionaries or translator `.dictionary`; checks every non-English admin locale against the union of dictionary keys, allowing common-copy rescue and reviewed English-identical terms. It also rejects unused allowances. (`T/apps/admin/src/lib/__tests__/untranslated-copy.unit.test.ts:36`; same file`:195`; same file`:212`; same file`:225`; same file`:271`)
- **Its gaps:** it does not discover all Jini/UI dictionaries or hardcoded rendered copy; does not compare placeholder sets; cannot establish whether keys remain used; and accepts any value different from English—including empty or incorrect translations. A key missing from every dictionary is absent from its union. (`T/apps/admin/src/lib/__tests__/untranslated-copy.unit.test.ts:37`; same file`:226`; same file`:233`)
- **Additional audit script:** `hygiene-audit.mjs` detects static missing/empty dictionary entries and hardcoded JSX, but documents limitations around imports, dynamic construction, variable-based copy, translation quality and stale keys. (`T/development/scripts/hygiene-audit.mjs:17`)
- **Recommended workflow:** add a deterministic `translate` command that extracts source keys, translates only added/changed messages, preserves approved values, and supplies a versioned glossary plus UI context. Record model/prompt versions. Gate missing/stale keys, blank values, placeholder names/counts and reviewed English-identical exceptions; retain rendered RTL smoke coverage. This addresses the existing scanner and fallback blind spots. (`T/development/scripts/hygiene-audit.mjs:17`; `T/apps/admin/src/lib/__tests__/untranslated-copy.unit.test.ts:225`; `J/packages/core/src/text/template-i18n.ts:33`)

## 4. Server and agent strings

- **Errors are partially localized:** UI wrappers translate known templates, but can interpolate raw `error.message`. HTTP timeout/unreachable/failure messages also contain literal English. Importing the i18n mechanism does not localize every server or transport error. (`T/apps/admin/src/features/posts/hooks/post-editor-file-upload.ts:82`; `T/apps/admin/src/lib/admin-http/request.ts:64`; same file`:80`; same file`:95`)
- **Approval dialogs deliberately resolve the operator locale:** tool registration reads `core.language.locale`; policy falls back to English if that read fails. `resolveOperatorLocale` provides the equivalent reusable server helper. (`T/apps/website/src/assistant/tool-registrations.ts:443`; `T/apps/website/src/assistant/tool-approval-policy.ts:63`; `J/packages/core/src/operator-locale.ts:29`)
- **Notifications:** transport receives already-authored `title`/`body`; translation belongs to the caller. The Settings test notification calls `t()` for both default strings. (`J/packages/ui/src/utils/notifications.ts:180`; `J/packages/ui/src/features/notifications/react/components/NotificationsTab.hooks.ts:53`)
- **Agent reply language is not guaranteed by the UI setting:** the inspected CLI and BYOK prompt assembly includes tool guidance and custom instructions, but no automatic `core.language.locale` instruction. A host wanting that behavior must explicitly add the resolved locale to its prompt policy. (`T/apps/website/src/server/inbound/assistant/agent-daemon-scope-runtime.ts:70`; `T/apps/website/src/server/runtime/composition/modules/assistant-byok-preflight.ts:78`)

## 5. Supported locales, exactly as shipped

The admin offers these **22**, in this order; the declaration explicitly does not certify complete translation coverage. (`T/packages/contracts/src/admin-locales.ts:2`; same file`:6`)

```text
en     English
es     Español
id     Bahasa Indonesia
de     Deutsch
zh-CN  简体中文
zh-TW  繁體中文
pt-BR  Português (Brasil)
ru     Русский
fa     فارسی
ar     العربية
ja     日本語
ko     한국어
pl     Polski
hu     Magyar
fr     Français
uk     Українська
tr     Türkçe
th     ภาษาไทย
it     Italiano
hi     हिन्दी
ur     اردو
bn     বাংলা
```

## 6. Port steps for another host app

1. **Import the mechanism:** `@jini-ai/core/text` for dictionary translation/interpolation; add `@jini-ai/ui` for `I18nProvider`, hooks and an optional language picker. Framework-free consumers need only the former. (`J/packages/core/src/text/index.ts:10`; `J/packages/ui/src/features/i18n/index.ts:12`; `J/packages/ui/src/index.ts:60`)
2. **Import reusable copy selectively:** UI settings dictionaries for UI tabs; optionally `ADMIN_COMMON_I18N` and relevant Jini feature factories. Bind the new host’s product name and overrides, following Tovu’s thin Posts adapter. (`J/packages/ui/src/features/i18n/index.ts:14`; `T/apps/admin/src/lib/i18n-common.ts:71`; `T/apps/admin/src/features/posts/posts-i18n.ts:15`)
3. **Copy/adapt only host policy:** the desired locale inventory, product-specific English keys/translations, and locale storage adapter. Do not copy the Language grid or translator implementation. (`T/packages/contracts/src/admin-locales.ts:6`; `T/apps/admin/src/lib/i18n-common.ts:39`; `J/packages/ui/src/features/i18n/locale.ts:91`; `J/packages/ui/src/features/language/react/components/LanguageTab.tsx:23`)
4. **Choose one locale owner:** simple apps can use provider detection plus a persistence port. Apps with asynchronous account settings should load the locale, pass `initialLocale`, then synchronize later changes through `setLocale`; designate one owner for document attributes. (`J/packages/ui/src/features/i18n/context.tsx:53`; `T/apps/admin/src/integrations/jini-admin/settings-locale-sync.hooks.ts:11`; `J/packages/admin/src/screens/settings/SettingsUi.tsx:198`)
5. **Adapt the checks:** carry over the untranslated-copy rule with the new host’s module registry and exceptions; add universal missing/stale/placeholder validation. Verify the actual `0.7.4` artifact before declaring source-only changes release-ready. (`T/apps/admin/src/lib/__tests__/untranslated-copy.unit.test.ts:36`; same file`:225`; `J/packages/admin/src/core/__tests__/i18n-common.test.ts:71`; `T/node_modules/@jini-ai/ui/package.json:3`)

No files were modified; no tests, builds or installs were run.