# Translating Do It For Me

The desktop and browser renderers share the same language preference. Settings → Language offers English, Español, and System language. The selected locale controls the document language, interface copy, and formatting. English messages are the default keys, so an untranslated key also serves as the English copy.

## Add or change interface copy

Use `useT()` from `@jini-ai/ui` and add the English key and Spanish translation to the nearest `*-i18n.ts` catalog. Register new area catalogs in `apps/desktop/src/renderer/i18n/dictionaries.ts`. Reuse a key when both the meaning and translation are the same.

```tsx
const { t, number } = useFormats();
const key = count === 1 ? 'Imported {count} file.' : 'Imported {count} files.';
return <p role="status">{t(key, { count: number(count) })}</p>;
```

Keep whole messages together and match placeholder names in every translation. Use the selected locale for `Intl.DateTimeFormat`, `Intl.NumberFormat`, `Intl.ListFormat`, and any locale-sensitive sorting. Use `Intl.PluralRules` for languages with additional plural forms. Include the ISO currency code when formatting currency. The renderer’s `useFormats()` hook provides the selected locale and common formatters. Pass date-only values with the intended timezone. Keep form values, storage and API fields, commands, and component identifiers in their existing formats.

Use `IconButton` with a translated `label` for icon-only controls. For other icon-only controls, use the same translated message for `aria-label` and `title`. Preserve user-authored titles, messages, transcripts, file names, and document content. Use the published package’s translator configuration when rendering package-owned controls.

`pnpm run i18n:check` checks renderer JSX text, display attributes, and literal branches of display expressions. It runs as part of `pnpm run gates`. Review strings supplied through functions, state, backend responses, and data-driven label maps when changing a screen.

## Add a language

1. Add the BCP 47 locale to `displaySettings` in `apps/desktop/src/contracts/app-data.ts` and add its native name in `apps/desktop/src/renderer/i18n/locales.ts`. Keep `system` in the preference schema.
2. Add the language's messages to each area catalog and compose the locale in `i18n/dictionaries.ts`. Include published component copy, register native dialog and notification copy in `main/localized-dialog.ts`, and configure any library that owns its locale separately, such as the spreadsheet grid.
3. Check placeholders, plural forms, date and number formats, accessible labels, and language persistence in browser mode. Check right-to-left layout if applicable. Use English as the fallback.
4. Run `pnpm run gates` and follow the [browser hand-check](../development/cloud/i18n-full-cloud-2026-12-01.md).

## Plugin catalogs

Agent plugins can include an optional `extensions.difm.i18n` object in `plugin.json`. Each locale maps the exact English display string to its translated string. Declarative app plugins can use the same optional field in `jini.plugin.json`.

```json
{
  "extensions": {
    "difm": {
      "i18n": {
        "es": {
          "Connect Example": "Conectar Example",
          "Send this command to {account}": "Envía este comando a {account}"
        }
      }
    }
  }
}
```

DIFM looks up the selected locale, its base language, and English, then falls back to the original message. Catalogs are scoped to the plugin’s display fields, including install and connect cards, credential labels and help, messaging settings, installed skills, and task-type labels. They do not change permissions, tool names, form values, or saved data. Keep placeholders such as `{account}` intact. The catalog supports up to 24 locale entries, 256 messages per locale, and 4,000 characters per key or translation. An invalid optional catalog is ignored.
