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

## Item 2: Agent Plugins page

### 5 Whys: "Review plugin does nothing"
1. Why did nothing seem to happen? The click staged the package and showed only a one-line "Install plugin" row below the catalog list, off-screen under 30 rows.
2. Why only a line? `PackageInstall` had no review surface; `plugin.prepareInstall` returned id/name/version and no files.
3. Why no files? The preview path (`package-install.ts`) read the archive but threw the file map away after validation.
4. Why was that never noticed? No check opened the staged package; the eye icon on Installed used a separate inspector.
5. Root: the install flow had no review step in the app layer; the files were available but never returned. Layer: app.

### 5 Whys: "Sign in with browser doesn't work" (Gmail)
1. Why did it fail? `plugin.connect` threw ERR-5D08-…, a generic incident.
2. Why generic? `resolveClient` threw "Missing or ambiguous OAuth client setup." and `describeFailure` turned it into a plain Error, which the diagnostics catalog maps to INCIDENT.
3. Why missing? No Gmail OAuth client ID/secret was saved; the Gmail credential cards could not save one either.
4. Why could the cards not save it? `plugins/agent/gmail/plugin.json`'s second card (oauth-client-secret) has no `keyHint`, so Jini's `parsePluginCredentialCards` rejects the whole set ("keyHint must be non-empty text") and logs `vault.read-plugin-credentials` incidents.
5. Root: missing client setup was reported as an internal error, not a person-actionable refusal; plus one invalid manifest field. Layer: app (both).
- Fixed: missing or partial client now refuses `HUMAN_REQUIRED` with "Save the … client ID and client secret under Settings > API Keys first, then select Sign in with browser again." (managed stdio and hosted HTTP OAuth), before any browser opens.
- Unit-proven: with a saved client, `authorize` calls `openBrowser` once with the provider's authorization endpoint, `client_id` and a `http://127.0.0.1:<port>/` redirect (`bundled-stdio-oauth.test.ts`). Not clicked for real in the hand-check, since in browser mode that would open the owner's default browser.
- Not fixed (needs team-lead OK, file outside my paths): the gmail `keyHint` line.

### What changed
- Add a plugin tab: one drop zone for a plugin folder or a .zip ("Choose a file", "Choose a folder"). A folder is zipped in the renderer (store-only, `folder-package.ts`; skips node_modules, .git, __MACOSX, .DS_Store) and goes through the same preview. The catalog list is gone from this tab.
- Review modal (`PackageReview.tsx`): Jini `PackageFilesModal` with the package's files (plugin.json selected), Cancel and Install plugin / Update plugin in the header, "New plugins start switched off." Binary or oversized files show a reason instead of content.
- Downloaded tab (agent): not-installed catalog plugins as plugin rows with an eye button that opens the same review modal; installing moves the row to Installed.
- AINSEP duplicate: the catalog lists a product once by name; an installed copy wins (`withoutDuplicateListings`).
- `plugin.prepareInstall` for the AI returns file names (first 100) and a count, never file contents.
- Empty-query `plugin.search` lists not-installed plugins first (the Downloaded tab reads it; limit stays 30, with a "Search to find a specific plugin" hint when full).
- Spanish for every new string; also the 5 item-0 strings the i18n guard flagged.

### Not done / owner decisions
- "Update available" on Installed rows needs `catalogPlugin.latestVersion` in `packages/contracts/src/plugins.ts` (asked team-lead). The AINSEP pair are different ids (`ainsep` 1.0.0 DIFM, `ainsep-browser` 0.7.1 Jini), so the Jini one is not an update of the DIFM one; it is now hidden.
- Syntax highlighting: Jini's `CodeWithLines` slot (filled from `@jini-ai/ui`) has none and the repo has no highlighter. Code shows with line numbers and wrap, no colours. Jini request, not built here.
- `PackagePreview.files` lives in `features/extensions/src/core/package-review.ts` until the contract carries it (asked team-lead).
- Feature-folder tests (`features/**/*.test.ts`) are not in the desktop `pnpm test` glob, same as the existing ones there.
- Re-adding an installed package (or a Trash-reserved ID, older version, changed package) now gives the reason ("This package revision is already installed.") instead of a generic incident: `package-install.ts` checks throw `CommandRefusal` (INPUT/CHANGED/UNAVAILABLE). Root: person-actionable package checks used plain Error, which the diagnostics catalog maps to INCIDENT. Layer: app.

### Checks run (item 2)
- Unit: `review-and-listing.test.ts`, `bundled-stdio-oauth.test.ts`, `folder-package.test.ts`: 10/10 pass. i18n guard: 0 missing keys.
- Hand-check (port 5195, throwaway data dir, bundled Chromium; `development/handchecks/owner-ui-1209b/item2-*`, results in `item2-results-{ui,signin,chat}.json`), all OK:
  - AINSEP listed once; Downloaded lists only not-installed plugins, no AINSEP duplicate.
  - Downloaded eye → review modal (plugin.json first); Cancel installs nothing; Install adds the plugin switched off and the row leaves Downloaded.
  - Add tab: no catalog list; Choose a folder; folder review skips node_modules; re-adding it explains "already installed"; a newer version offers Update plugin and updates.
  - Zip review → Cancel leaves it uninstalled.
  - Installed: 5 Sign in with browser buttons; Gmail without a client shows the API Keys message, no error ID.
  - Real chat (Codex, GPT-6.2 Sol): "Install the Formspree agent plugin from my downloaded plugins. Leave it switched off." → "Plugin install?" approval card → Confirm → installed, `enabled:false`.

## Item 6: API keys modal

### What changed
- **Filter:** a search box above "Choose providers and plugins" narrows the checkboxes as you type (all words must match; boxes that are checked but hidden still count). "No providers or plugins match." when empty. View-only, so no new command: the AI already passes targets to `secrets.save`.
- **Connect (Gmail, Google Calendar):** a failed Connect now shows the reason inside that row ("Save the Google Calendar client ID and client secret in Add your API keys > Plugins first, then select Sign in with browser again.") instead of a generic "Sign-in did not complete" line at the top of the list, often scrolled out of view. A cancelled sign-in shows nothing.
- The sign-in refusal text pointed to "Settings > API Keys", a page that does not exist; it now names the real place.
- Add plugin: a refused package no longer starts with "Cannot run operation plugins.install.".

### 5 Whys: "Connect does nothing"
1. Clicking Connect showed no visible change → the failure line rendered at the top of the dialog body (`useKeyInventory.run` fallback), out of view when the row is lower down (`item6-before-click-Gmail.png`).
2. Why the fallback and not the reason → `KeyRow` passed every connect error to the fixed `keyText.connectError`, dropping the host's `CommandRefusal` text.
3. Why does Connect fail at all → OAuth plugins need a client ID/secret first; the refusal said to save them "under Settings > API Keys", a page that does not exist.
4. Why can Gmail never connect → `plugins/agent/gmail/plugin.json`'s oauth-client-secret card has no `keyHint`, so Jini's `parsePluginCredentialCards` rejects the card set and the Gmail client ID/secret rows never appear in the modal. Google Calendar has its rows.
- Root: connect failures were reported as one generic line away from the row, with a wrong path, and Gmail's client cards are invalid. Layer: app.
- Fixed here: the in-row reason and the path. **Not fixed (needs permission, outside my folders):** add `keyHint` to the Gmail oauth-client-secret card in `plugins/agent/gmail/plugin.json`.

### "Add key does nothing" (Deepgram, Discord, Email)
Not reproduced. In browser mode, from both the top-bar key button and the setup wizard's Plugins step, Add key opens the inline form for all three, and a Deepgram key saves and removes (`item6-before-click-*`, `item6-before-wizard-click-*`, `item6-after-plugins-add-key-discord.png`). In the owner's data all three plugins are enabled, and diagnostics show no key or connect incidents. Waiting on team-lead for where the owner opened it, or a screenshot.

### Several keys per integration (question only, not built)
Not today. Each provider or plugin credential slot holds one key; Replace key swaps it. Custom keys can be saved many times with "works for" labels, but the label is a note only. Nothing picks between accounts.

### Checks run (item 6)
- Unit: `key-feedback.test.ts` and `bundled-stdio-oauth.test.ts`: 6/6 pass. i18n guard: exit 0, no new findings.
- Hand-check (port 5195, throwaway data dir, bundled Chromium; `development/handchecks/owner-ui-1209b/item6-*`), UI all OK:
  - Deepgram, Discord and Email Add key open their forms.
  - A Deepgram key saves, then removes.
  - Gmail and Calendar Connect show the reason in the row.
  - Filter: "goo" leaves the three Google rows; "zzzz" shows the no-match line; clearing restores all and keeps the checked box.
- Real chat (Codex, GPT-6.2 Sol):
  - "Show me the screen where I manage my API keys." → `ui.open_keys` → the dialog opened. OK.
  - "Open the API keys window so I can paste my Deepgram key." → the AI called `secrets.requestCredential` (deepgram-transcription, api-key) instead. The secure card appeared, but about 40 s later the engine ended its turn and the card was cancelled ("Credential request closed."). It still offers Open API Keys.
  - 5 Whys for the closed card: the card closed → the bridge tool got "Tool execution cancelled" at the end of the run (event log cursor 46–47) → Codex ended the turn while the card was still waiting → a secret card is a surface the run does not wait on, unlike approval cards, which pause the run → Root: secret cards are tied to the engine turn, so the turn ending closes them. Layer: Jini/chat, not the API keys modal. Logged in Tovu's bug inbox.
