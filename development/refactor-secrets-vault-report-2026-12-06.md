# Wave 2 Secrets–Vault

Started at `1f5d2ac4` on `codex/refactor` and rebased onto `5788c989` before final checks. Batch 1 publishes the Vault seams for Chat, Extensions, Messaging–Notify and Admin. The extraction does not consolidate keyrings, migrate the profile or change fast-API execution or OAuth policy.

## What moved

| Before | After |
| --- | --- |
| Desktop `main/secrets*.ts`, `desktop-vault*.ts`, `secret-*.ts`, `api-key*.ts`, `fast-api-keys.ts` and `website-logins.ts` | `@difm/secrets-vault/adapters` owns SQLite, sealing, key resolution, key checks, website-login storage and secure cards. The feature's core owns pure API-key metadata and exact site matching. Package discovery and OAuth operations stay in app bridges. The existing cross-slice MCP redaction and vault integration checks remain in the app. |
| Desktop `login-approvals.ts`, `login-commands.ts`, `login-csv.ts`, secret/key registration and the plugin credential request | `@difm/secrets-vault/tools` holds the Zod command definitions and approval flow. `main/composition/slices/secrets-vault.ts` binds the existing IPC/HTTP aliases to the same registry the assistant uses. There is no new dispatcher, and no change to the existing UI-only parity exemptions. |
| `renderer/pages/Secrets.tsx`, `passwords/`, `secrets-i18n.ts` and styles | Feature React views and relative CSS, with the Spanish catalog in core. App route wrappers supply hooks, UI slots, typed commands, clipboard and local CSV download. The route renders inside the existing R1d page boundary. Shared workspace context still includes the Saved secrets and Passwords tabs. |
| Desktop secret, key and login contracts | `@difm/contracts` owns the DTOs, channel constants and Zod schemas. Compatibility exports keep the existing app paths available. The parity scanner reads the relocated request discriminators. |
| Fixtures | `./testing` exposes scoped status and revision doubles, a disposable SQLite factory, and `runVaultCredentialUseContractTests(factory)`, `runVaultLoginGrantsContractTests(factory)` and `runVaultPluginStatusContractTests(factory)`. No production code imports these helpers. |

## Published seams in `@difm/contracts`

- **Extensions and host-provisioned credentials** use `VaultReference` and `VaultCredentialUse` after the app resolves a granted reference. `VaultPluginStatus<Plugin>` projects credential metadata only for the requested plugins and lets their setup check the saved Voice reference. Values do not enter plugin status or health contributions.
- **Messaging–Notify** plugs in `VaultMessagingConnection` for a channel's connection state and connect/disconnect operation. The app opens messaging's existing workspace/provider/binding-scoped vault separately. The feature does not run messaging.
- **Chat and browser/computer sign-in** use `VaultFastApiUse` and `VaultFastApiCredential` for the executor's model-selected credential, and `VaultLoginDestination`, `LoginTarget` and `VaultLoginGrants` for an exact-origin fill. These are trusted host ports, not tool return values. Secret capture remains a private form. Chat lists are redacted and destructive credential removal still requires review.
- **Admin and diagnostics** share `vaultKeyFiles`, `masterKeyEnv`, `mcpVaultKeyEnv` and `VaultActor` for compatibility and Trash. `VaultDiagnostics` and `VaultPublicProbe` let the app supply safe incident reporting and the existing public HTTPS probe.

The host boundary is `main/composition/bridges/vault-*.ts`. Admin retains `DIFMBAK1` archive handling, key selection and restore/rollback. Existing scopes, HKDF salts, schemas, and the three paths `secrets-master.hex`, `app-vault-key.hex` and `vault.key` are unchanged. Unencrypted backups keep stripping credential data. Any future consolidation must be serialized with Admin restore and rollback. No OS keychain or Electron safeStorage is used.

## Guards

Trusted guard base `bc7baabc`. Relative to the Wave 2 starting head, `guards:prepare` removed the following allowances. No allowance or exemption grew, no guard changed, no moves needed a debt transfer and all 13 frozen files stayed byte-identical.

| Measure | Before | After |
| --- | ---: | ---: |
| Exact guard findings | 1,429 | 1,384 |
| Type-cycle edges | 145 | 135 |
| Hook-injection findings | 818 | 799 |
| Renderer-effect findings | 209 | 193 |
| Error ratchet total | 581 | 549 |
| Catches ignoring the error | 417 | 394 |
| Uncataloged catch copy | 146 | 137 |
| Vague error copy | 18 | 18 |

Measured with generated web-host output outside the checkout. All four existing unresolved-import allowances are unchanged. The 10 graph drops came from API keys (1), plugin credential tooling (1), Chat IPC (1), audio (1), and messaging wiring and voice (6). Hook and effect drops came from moving the page views to injected hooks and typed renderer actions. The error drops cover legacy wire wrappers, login CSV handling, startup redaction, API-key probes, plugin credential discovery and renderer failure handling. R1d records unexpected adapter failures with fixed operation names and sanitized incident data. A bundled Gmail credential-card declaration already rejected by the parser still falls back as before, and now produces a sanitized discovery incident.

## Cloud verification

- After `git pull --rebase origin codex/refactor`, both `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed. Parity covered 603 routes and IPC actions with zero classifications missing. Transport, turn-one tools, typecheck, build, feature conformance, both exact ratchets and the 538-name playbook fixture check passed.
- The emitted browser host was hand-checked on loopback with a disposable profile. The check covered authentication, empty status, revision checks, safe error correlation, saved key metadata, login creation and reveal, import preview and duplicate skip, export, site grant removal, and the API Keys open event.
- A legacy-shaped disposable profile used the old fast-API reference table and all three existing key identities. Encrypted backup restore after restart recovered the provider reference, login, origin grant and separately sealed MCP credential. The plain backup also created successfully. No real accounts or profiles were used.
- The isolated Linux x64 build at `11bc2f7b` used a frozen pnpm install and Electron Builder. From the staged executable in Node mode, all five Vault entries resolved inside ASAR with no feature sources or workspace links. Both stylesheets, the relative renderer bundle, bundled Fast API presets and companion resources were present. The packaged Vault wrote and read an encrypted SQLite credential and resolved the corresponding Fast API model.
- The pinned Playwright Chromium download was denied by the Cloud network policy. The check used the emitted host's authenticated HTTP and event transports. Interactive UI and real-engine chat checks are left to the owner. No test suites, evals or journeys ran.

## Owner Mac UI and chat checks

Use an empty disposable profile and another created by the previous build, with a known fake credential and website login. Use a separate Electron profile and a free loopback browser port other than 5176. Repeat the chat prompts in full Chat and the docked assistant. Run the final pass from the staged Mac app. Use a disposable same-origin sign-in page other than the app's own origin, and keep provider tests on approved fixtures.

| UI check | Exact chat prompt and expected result |
| --- | --- |
| Open Secrets and switch tabs using mouse and keyboard. Open the API Keys dialog, visit Providers, Plugins, Custom and Passwords, and close/reopen it. Add a fake custom credential named **Vault Fixture** with a compatibility target. | “Open Secrets, switch to Saved secrets, list the saved credential labels and what uses them, then open the API Keys dialog.” Verify page context, no credential text in chat and no automatic credential submission. |
| In an interactive chat, enter a fixture value in the secure card. Dismiss a second card, then rotate the original with a fresh fake value. Check masked status and that a stale revision cannot be applied. | “Save a custom credential named Vault Fixture. Open a secure form and do not ask me to type the value into chat.” Then “Replace the Vault Fixture credential using a secure form.” Deny one request and verify nothing changes. |
| Check provider rows for missing and saved keys, and plugin rows for login required, disabled and connected where fixtures permit. Try an approved Test, Connect and Remove and verify status and invalidation. | “Tell me which installed plugins still need credentials. Open the API Keys dialog so I can review their setup.” Confirm chat can locate the state and hand off private entry/provider sign-in without obtaining the values. |
| Move **Vault Fixture** to Trash. Cancel once, then approve and restore it from Admin → Trash. | “List my saved credentials. Find the exact Vault Fixture label and propose moving only that credential to Trash. Wait for my approval.” Then “Find Vault Fixture in Trash and tell me how to restore it.” Confirm chat cannot bypass the owner-only restore. |
| Add and edit a login for a test page at `http://localhost:5198`. Try generate, show/hide, copy username/password, note, aliases and search. Decline, allow once and then grant always on the real test origin. Revoke permission and retry. Navigate to a different origin with the same form and check refusal. | “Open Passwords. Find the saved login for http://localhost:5198 and fill the active form without submitting. Ask me first and never show the password.” Then “Use the saved login for this form and submit it only after my approval.” Verify a fresh grant after revocation and no reuse on another origin. |
| Preview a Chrome-format CSV with new, duplicate and invalid rows. Exercise Skip, Replace, Cancel and export. Move a fixture login to Trash. | “Show me my saved login references for http://localhost:5198. Tell me where to import or export a password CSV without reading its contents in chat.” Verify local password reveal, transfer and destructive review still use the same owner-only paths. |
| Create one plain and one encrypted backup, restore an old-format encrypted archive into a disposable profile, and reopen. Verify Fast (API key), site permissions and test connections. Check canceling a staged restore. | “List my local backups and tell me whether a restore is pending. Create a local backup without credentials.” Verify encrypted archive creation and restore still request the passphrase only in the private owner UI. |
