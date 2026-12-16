# OpenCode provider picker: config-file providers (2026-12-16)

Provider IDs now come from the union of `auth.json` keys and the keys of the `provider` object in `$XDG_CONFIG_HOME/opencode/opencode.json` and `opencode.jsonc` (JSONC comments and trailing commas accepted). Only IDs leave the adapter; option values (API keys, base URLs) are never returned or logged. Any parse error still yields `[]`, and the Beam Free / free-default exclusions are untouched.

New test `apps/desktop/src/main/desktop-agent-opencode-providers.test.ts` (temp XDG_DATA_HOME/XDG_CONFIG_HOME): config-only and auth providers are listed and fed through `bindAgentScan` (unconfigured catalog provider dropped, no option values in the picker output), and a malformed config yields `[]`. Ran it with `node --import tsx --test`: 2/2 passed. Also ran the existing engine inventory fixture (passed), Oxlint on both changed files (clean) and `tsc -b features/chat/tsconfig.build.json` (clean).

Not verified: the existing `desktop-agent-runtime` fixture could not run in this checkout because unrelated workspace packages (`@difm/admin`) were not built; no live OpenCode login or browser hand-check was possible here.
