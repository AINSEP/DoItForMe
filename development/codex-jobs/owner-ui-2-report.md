# owner-ui-2 report (builder2, branch opus/owner-ui-2)

Brief: `development/codex-jobs/owner-ui-batch-1209b.md`, items 0, 2, 6, 7.

## Item 0: redaction and "Redact in chat"

### 5 Whys
1. Why did chat show "[REDACTED]ded" for "added"? A 2-letter saved value (`ad`) was in the exact-secret list, `packages/contracts/src/redaction.ts` (`rememberSecret` accepted any non-empty value).
2. Why was a 2-letter value there? Startup (`loadRedactionSecrets` in `features/secrets-vault/src/adapters/secrets.ts`) remembered every vault token, and login priming remembered every password, whatever their length.
3. Why did it stay after the owner moved it to Trash? Nothing forgot values. The set only grew, and login priming read rows with `includeTrash`.
4. Why was a length rule missing? Jini's `redactSecrets({ exactSecrets })` has no minimum, and DIFM had no per-secret choice: every saved value was treated as a token.
5. Root: exact-match redaction had no minimum length, no per-secret opt-in, and no forget-on-Trash. Layer: app (DIFM wiring), plus Jini (no minimum in `exactSecrets`; see `development/jini-requests-redaction-min-length-2026-12-09.md`).

### What changed
- `packages/contracts/src/redaction.ts`:
  - adds `exactRedactable()` (at least 8 characters, or 12 when letters only);
  - adds `forgetSecret(owner)`;
  - keeps values per owner, so app-minted values (master key, OAuth and session tokens) stay always on.
  - Pattern redaction (`sk-…`, bearer) is unchanged.
  - Explicit `exactSecrets`, such as the MCP stdio guard, still redact short values.
- Vault:
  - "Redact in chat" is stored as `meta.redactInChat` through a validated vendor meta parser;
  - it is off by default for existing and new secrets;
  - startup and restore remember only rows that are toggled on and not in Trash;
  - Trash forgets the value; restore re-remembers it;
  - rotation keeps the toggle unless the new value is too short.
- Command `secrets.set_redact_in_chat` (id, expectedRevision, on):
  - turning on needs no review;
  - when the agent turns it off, the owner must approve;
  - values that are too short get refused with `[DIFM_INPUT] Too short to hide in chat…`.
  - It has a parity entry (routes /secrets and /secrets?tab=saved) and an example.
- `secrets.list` now returns `redactInChat` and `redactable`, never values.
- UI:
  - the Secrets row has a "Redact in chat" switch with a Jini `InfoTip` showing the exact tooltip;
  - the switch is disabled with a reason when the value is too short;
  - the rotate form and the Passwords form warn "Too short to hide in chat".
- Website-login passwords (owner decision 12-09): the same toggle, default OFF.
  - Stored as `meta.redactInChat` on the login row; editing keeps it unless the new password is too short.
  - Trash forgets the password; restore re-reads it.
  - Command `logins.set_redact_in_chat` takes a login id, or a site plus optional username. The AI can name a login the way the owner does. It has the same approval rule for turning off, a parity entry (/secrets?tab=passwords) and an example.
  - Each Passwords row has the switch.
- Only app-minted values (vault key, OAuth and session tokens) are always redacted.
- Add forms: the Add secret form and the API keys "Custom keys" form both have the switch (off, disabled while the value is too short). `secretCreate` and the custom key request accept optional `redactInChat`.
- Renderer: `secrets.set_redact_in_chat` and `logins.set_redact_in_chat` are appended to the renderer-command allowlist, with `ipc difm:commands:invoke/…` parity keys.

### created_at shows 1969
The stored data is fine. A probe and a copy of the owner's DB, deleted afterwards, both show ISO text such as `2026-12-10T04:09:20.654Z`. A reader that coerces that text to a number gets 2026 (ms), which is 1970-01-01 00:00:02 UTC, or Dec 31 1969 in US local time.

Coordinator says this is a bug to fix. I could not find a reader that does the coercion:
- no vault, Secrets, Passwords, API keys or Trash UI renders these dates;
- Jini's repo passes `created_at` through unchanged;
- there is no numeric `new Date(…)` or `parseInt` on it.

Closed: the brief (updated 21:13) drops this item as a coordinator query error (an SQLite cast of ISO text gives 2026). No app code change.

### Tests run (targeted, local)
- `apps/desktop/src/main/composition/bridges/vault-redaction.test.ts`: 5/5 pass.
  - A 2-letter secret leaves "added" intact.
  - The toggle is off by default, and turning it on makes the value redact.
  - Too short can't be turned on.
  - Save, then Trash: the value no longer redacts; restore brings it back.
  - A login in Trash stops redacting.
- `apps/desktop/src/main/secrets.test.ts` 4/4 and `src/main/commands/command-surface.test.ts` 3/3 pass.
- `development/tool-coverage/behavior-redaction.test.mjs` is new and was not run locally, because it needs the full coverage fixture. CI runs it.
- After the Passwords change: vault-redaction + secrets + command-surface, 13/13 pass. `pnpm run parity`: 705 routes and IPC actions, 0 classification errors.
- Gotcha (Node 24.2): `scripts/register-test-renderer.mjs` (registerHooks) crashes with ERR_INVALID_RETURN_PROPERTY_VALUE on CommonJS deps (yauzl, yaml, semver). Run main-side tests without it: `npx tsx --conditions=@difm/source --tsconfig tsconfig.renderer.json --test <file>`.

### Hand-check (browser mode, port 5195, throwaway data dir, bundled Chromium)
Screenshots and `item0-results.json` are in `development/handchecks/owner-ui-1209b/`.
- Clicks, all pass:
  - Secrets: the toggle starts off; a short value's toggle is disabled; both tooltips show the exact text; the owner turns it on and off with no approval.
  - Add secret: the short warning shows, the toggle is disabled while the value is short, and a long value saves with the toggle on.
  - Passwords: the toggle starts off; a short password's toggle is disabled; on and off both work; the edit form shows the short warning.
- Real chat (Codex, GPT-6.2 Sol), all pass:
  - "Turn on Redact in chat for HC long …" turned it on.
  - "Turn it off again" showed the "Stop hiding a credential in chat?" card. After Turn off, the value was off.
  - "Hide my website password for https://hc-login.example (username …)" turned the password toggle on.
- Script lessons:
  - Under load (about 240), the first page load took more than 30 s.
  - The setup wizard covers the page; click "Set up later".
  - When the AI navigates, the conversation moves to the dock, so a script must follow the visible chat section.
