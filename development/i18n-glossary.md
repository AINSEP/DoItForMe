# DIFM translation glossary

English is the source. Translate concise UI messages by hand; no translation API is used. Keep placeholders, punctuation with structural meaning, URLs, code, CLI names and identifiers intact. Read complete messages in their feature context. Never translate a message by replacing individual English words.

| Source | Meaning and translation policy |
| --- | --- |
| DoItForMe / Do It For Me | Product brand: retain exactly as written. |
| Inbox | Work requiring attention; use the locale's normal inbox term. |
| Library | Saved documents and files; use the locale's normal library term. |
| Office | Document editing area; translate the category, not the product brand. |
| Docs | Documents, not developer documentation. |
| Sheets | Spreadsheets, not sheets of paper. |
| Views | Saved ways to display data. |
| Custom pages | User-created pages. |
| plugins | Installable app extensions. Keep “plugin” when that is the standard local term. |
| agent plugins | Packages extending an AI assistant's tools and guidance. |
| skills | Reusable assistant instructions, not a person's abilities. |
| vault / secrets | Encrypted credential storage / confidential credentials. |
| approvals | Human permission for a specific action. |
| Tasks / Trash | Work items / recoverable deleted items. |
| API key / BYOK / CLI / MCP | Keep API, BYOK, CLI and MCP identifiers; translate surrounding words. |

`npm run i18n:translate -- --locale de --export /tmp/difm-de.json` exports only missing/stale/invalid entries with this glossary and English source hashes. Fill `text` by hand, review, then `npm run i18n:translate -- --import /tmp/difm-de.json`. Import validates the entire packet before writing. It cannot silently bless an outdated source hash. `npm run i18n:missing` reports coverage; `npm run i18n:translate -- --check` fails on missing, stale, blank, obsolete or placeholder-invalid entries. Renaming an English key yields a missing new key and an obsolete old key.

Initial shared-copy translations are adapted from Tovu's existing catalogs, read-only, and its installed published Jini dictionaries. DIFM-specific copy is authored in this repository. Coverage describes catalog validity, not certification by native-language reviewers.

English-identical translations require an explicit, locale-scoped entry in `apps/desktop/scripts/i18n/reviewed-identical.json`. The initial reviewed list covers brand names, code examples, structural templates/units and established local cognates (for example French “Source”, German “Name”, Spanish “No”). It is not permission to leave new messages untranslated. `IDENTICAL` diagnostics identify unreviewed values. The packet instructions are version 1; the source revision is per-entry SHA-256 (first 16 hex digits).
