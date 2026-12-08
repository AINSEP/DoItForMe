# R2 Extensions — 2026-12-06

Started from `000bb188` on `codex/refactor` after Chat, Secrets Vault and Notes–Office, then rebased onto Messaging–Notify at `e2af40c2`. Extensions is a private `@difm/extensions` workspace generated from the Library–Media scaffolder. It has the five standard source-first and emitted ESM entries. There is no second command registry, new persisted schema, or bundled plugin manifest change.

## What moved

| Previous desktop surface | New owner |
| --- | --- |
| `main/plugins` package discovery, archive validation, installs, local server sessions, layers, registry, auto-plugin guidance, connection controls, credential declarations, setup, downloaded runtimes and reviewed-skill store | Feature adapters. ZIP handling, bundled catalog identities, install and update ordering, review state and scoped approvals keep their existing paths and formats. |
| `main/skills` import, compatibility, translation and file/terminal grants | Feature policy, source and file adapters, and `./tools`. The existing allowlists, file and process limits, exact-file and executable revision checks, and owner approval rules remain. |
| `main/browser-tab`, `main/computer-use`, `main/action-modes` | Feature selection, computer policy and session/audit adapters, action routing and settings store, and Zod catalog. The app supplies the real provider loaders, native controls, dialogs, publishers and sender checks. |
| `main/external-mcp*`, `desktop-mcp-wiring`, `mcp-ui-sandbox`, `fast-api-executor`, `web-tools` | Feature adapters own the MCP connection stack, source and grant persistence, credential redaction, OAuth/session composition, sandbox document, and provider executor. `./tools` owns integration management and granted calls, public web reads, plugin discovery/install/use and imported skill commands. App-only secret-card IPC, scoped observation, protocol registration and platform dialogs remain host bindings. |
| Plugins, Agent Plugins, installed packages and inspector, Skills, Integrations, Action Mode Settings and audit views | Feature React views, translated copy, and relative CSS. The renderer composition supplies hooks, shell primitives, scoped bridge actions and sign-in links. The existing R1d route and shell boundaries remain. |
| Shared plugin, skill, MCP, provider and action mode wire shapes | Pure DTOs and Zod schemas in `@difm/contracts`. Existing app contract paths re-export the same definitions. The rebase preserves Messaging–Notify’s existing `pluginChannel` and external-link contracts. Parity inventory follows the relocated discriminators. |

## Composition and packaging handoffs

- `main/composition/slices/extensions.ts` is mounted once in the manifest. Extension catalogs register in the same dispatcher used by checked Electron IPC, authenticated browser RPC and assistant MCP. No channel, command ID, risk, or parity classification was added. Renderer action ports project onto those existing aliases. Native upload, stream and change events remain host-owned transport details.
- Chat supplies `ChatRunCaller`, `ChatScopeReader`, `ChatContextSlot`, `ChatToolProfile`, `ChatPluginTurnSlot` and `ChatPluginUsage`. Tool availability still uses the initiating run and existing foreground, background, skill, and phone scopes. The Views placement callback accepts a scoped result and returns an ID. Extensions does not import the Views or Chat workspace.
- The Vault bridge supplies `VaultFastApiUse`, `VaultCredentialUse`, `VaultPluginStatus` and exact-origin login destinations. Extensions does not open a credential store or receive extra Vault CRUD access. Setup and health use typed plugin metadata contributions, not secret values. The existing Admin and Settings entry points remain in the shell.
- Tasks supplies its typed contribution and observed read receipt. The app keeps the task transaction and Trash policy. SQLite tables, names, migrations and credential references were preserved. `./testing` exports memory and SQLite MCP persistence fixtures and `runExternalMcpStoreContractTests(factory)`, which is not imported in production.
- The Electron/native host bridges remain at the original compatibility paths. These include the browser-tab `bridge.mjs` loader, computer-use declaration-selected provider and optional runtime, AINSEP's `companion.mjs` and `catalog.mjs` launch, and the curated resolution of installed Jini plugin package exports. These are deliberate runtime-discovery edges. The app also retains the Chat skill-learning run bridge, Library media/save bridge, and registry write observer. No vendor code, manifests, companion extension, signing settings, or bundled-engine paths moved out of `plugins/agent/<id>`.
- The feature declares its static `playwright-core` driver. Desktop ships it as a production dependency. Documents' browser-mode slide capture enters it through `main/composition/bridges/extensions-browser.ts`. The native offscreen path is unchanged. Keep the root dev dependency for eval and development callers. No Chromium is downloaded by this adapter. Keep `@difm/mcp-oauth` horizontal and build it before Extensions.
- R1d receives sanitized incidents for MCP startup and lifecycle, optional runtime failures, plugin discovery and guidance, scoped credential/control outcomes, view placement, and Fast (API key) adapter failures. User cancellations and expected missing capabilities remain distinct from failure. Existing release/native-host output and companion registration still require the staged Mac check.

## Guard and error ratchets

Trusted base `bc7baabc`. `guards:prepare` removed 166 exact findings and 53 error findings. Comparing finding identities and values, no allowance was added or increased, no scanner or exemption changed, and the 13 frozen files are unchanged.

| Finding group | Batch 1 head | Messaging–Notify base | With Extensions |
| --- | ---: | ---: | ---: |
| General exact findings | 1,285 | 1,253 | 1,087 |
| Additional type-cycle edges | 108 | 108 | 81 |
| Hook-injection findings | 753 | 728 | 632 |
| Renderer effects | 181 | 175 | 135 |
| Max depth | 9 | 9 | 8 |
| Cognitive complexity | 28 | 27 | 25 |
| R1d error findings | 519 | 492 | 439 |
| Catches that ignored the error | 375 | 355 | 319 |
| Uncataloged catch copy | 127 | 120 | 106 |
| Vague error copy | 17 | 17 | 14 |

## Cloud verification

- After `git pull --rebase origin codex/refactor`, both `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed. The combined branch inventoried 618 routes and IPC actions with zero parity classification errors. Transport, turn-one tools, source and emitted typechecks, main/preload and renderer builds, six feature packages, both exact ratchets, and the 538-name playbook fixture check passed.
- Node 24.22.3 and pnpm 10.33.2. The loopback hand-check used the emitted browser host, a disposable profile and port 5197, before and after the rebase. It covered unauthenticated rejection, installed plugin inventory/search/inspector, Hermes compatibility catalog and reviewed-skill list, AINSEP missing and computer runtime uninstalled states, HTTP integration add/remove, local stdio discovery, exact-tool grant and revoke, action-mode permission round trip and MCP UI sandbox CSP.
- The feature and app host no-emit source projects typechecked. An isolated frozen pnpm install built the desktop. Electron Builder 26.18.0 staged Linux x64 on Electron 43.8.13 before and after the Messaging–Notify rebase. The rebased artifact was built at `ca809788`. From the staged executable in Node mode, all five Extensions entries resolved from emitted files in ASAR, with no feature source or workspace symlink. Playwright, feature CSS, relative renderer assets, browser-tab, computer-use and AINSEP modules, and the companion extension manifest were present. The staged SQLite adapters read and wrote a disposable integration and action-mode grant.
- No test suites, evals, journeys, browser downloads or real-account checks ran. The HTTP check does not claim live renderer, engine, OAuth or native companion coverage.

## Owner Mac UI and chat hand-check

Use an isolated staging profile and separate free loopback port, never 5176. Run applicable prompts in both full Chat and the dock. Use a disposable local MCP server, ZIP, and available browser profile without production credentials. Stop if a staged command asks for an unexpected capability.

| UI or staged check | Exact chat prompt and expected behavior |
| --- | --- |
| Open Plugins and Agent Plugins. Browse the installed and available tabs. Preview a disposable validated ZIP, cancel once, then install. Confirm new installs start disabled, toggle only that plugin, and inspect file, notes, improvements and data tabs. Exercise keyboard tabs, overlay save/remove and package Trash/restore. | “Find the installed Agent Plugin named Extensions Fixture and tell me whether it is enabled. Preview its declared skills. Ask before enabling it, and do not run any plugin tool.” Then “Read the plugin’s local notes and add the sentence ‘Staged Mac check’.” |
| Enable a bundled disposable guidance plugin. Start a chat with automatic Agent Plugins in ask mode. Allow once, then exclude it in the Using strip and reopen the conversation. Confirm the same plugin usage, decisions, route and tab context in Chat and the dock. | “Which Agent Plugin guidance is available for this task? Wait for my choice before using it. After that, tell me the page and tab behind this chat and exclude that plugin from this chat only.” |
| Open Skills and exercise Installed, Import from Hermes, the permission review, and the learned-skill draft/history dialogs. Deny file/terminal access once. Compare compatibility before and after install, and confirm the selected skill cannot access a protected profile path. | “Find an installed skill for working with a text file. Tell me its compatibility and declared access first. Do not use the terminal or read a file.” Then “Save a new skill named Extension Check as a draft. Do not enable or grant access to it.” |
| Add both disposable HTTP and stdio servers in Integrations. Check readiness and the tool list, grant a read and a write separately, revoke and reconnect, then remove and restore the user-configured source. For a bundled OAuth fixture, cancel once, complete sign-in in the provider UI, then disconnect. Confirm grant fingerprints, read/write split, and redacted logs. | “List the granted tools on the Extensions Fixture integration. Read only record Demo-1. Then propose changing its label to Staged only if that exact write is granted. Wait for my approval, and if I decline, do not retry.” |
| From Settings → How the AI can act, exercise preview, grants and revoke, install/remove the optional computer runtime if supported, verify the consent card, and use the native Stop button and hotkey. Test unsupported/missing provider states as well. | “Which action mode would you use for the Extensions Fixture site? Don’t use the computer or browser if it is not already shared. If you need permission, tell me what to review.” |
| In the staged Mac build, open AINSEP settings and check not-installed, incompatible and compatible companion versions. Verify a disposable browser's explicit share, deny once, allow once, stop and reconnect. Repeat after restarting. Check that the native host and browser companion use their packaged files, and that the MCP UI frame stays isolated. | “Tell me whether AINSEP is installed and which browsers are connected. Don’t open or control a browser. After I share the test tab, tell me whether you can see it and ask before changing anything.” |
| With an approved fixture credential, select Fast (API key), verify the model and granted tool ID, and decline a metered action. Exercise cancellation and missing key UI and check that the value stays out of chat, Activity and diagnostics. Repeat browser-mode slide capture with an already-installed Chromium, and Mac native slide capture without it. | “Tell me which Fast model this chat uses and which Extensions Fixture tools are available. Don’t call anything metered or reveal any credential.” Then “Capture a preview of slide one. Do not change the deck.” |
