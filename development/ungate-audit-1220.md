# DIFM gate audit, December 20

Baseline: origin/main at `6b8b6f541310258fa00eee70723e734978f52c58`. Locations below refer to the baseline.

| Path:line | What it blocks | Class | Action |
| --- | --- | --- | --- |
| features/extensions/src/adapters/plugins/bundled-catalog.ts:20 | One unknown catalog field rejects all bundled entries | VIOLATION | Strip unknown fields and validate known fields |
| features/extensions/src/adapters/plugins/bundled-catalog.ts:19 | Bundled entries with no enablement field start disabled | VIOLATION | Default both entry forms to enabled |
| plugins/agent/catalog.json:38 | Jev starts disabled | VIOLATION | Use the enabled default |
| features/extensions/src/adapters/plugins/registry.ts:38 | New plugin installs start disabled | VIOLATION | Default new installs to enabled and preserve stored user settings |
| features/extensions/src/adapters/plugins/package-install.ts:110 | Imported skills with capability declarations are disabled automatically | VIOLATION | Use the install default |
| apps/desktop/src/main/commands/mcp.ts:44 | Task, scheduled, and phone sessions see only an app-selected command profile | VIOLATION | Removed the run-profile allowlists for registered agent commands. Internal routes and fixture policy are recorded separately. |
| features/extensions/src/adapters/external-mcp.ts:63 | Remote tools require grants before they can run | VIOLATION | Removed grant-based discovery filtering in integration.listTools. Execution grants still apply and need removal. |
| features/extensions/src/adapters/plugins/regular-packages.ts:35 | Tier checks restrict regular plugin installs to declarative packages | VIOLATION | Removed the DIFM tier rejection from installation. Jini archive integrity and the existing execution boundary still apply. |
| features/views-design/src/adapters/views/plugin-page-runtime.ts | Trust classes limit executable plugin UI | VIOLATION | Outstanding. The reviewed-sandbox requirement still filters page execution; preserve digest verification separately. |
| packages/sheets/src/limits.ts:11 | Saving an analytical query refuses more than 1,000 rows | VIOLATION | Raise the save limit, retaining DuckDB external-access protection |
| packages/sheets/src/adapters/duckdb.ts:63 | Saved queries reject output beyond 1 MB | VIOLATION | Raise the saved-result budget to 10 MB |
| packages/sheets/src/adapters/duckdb.ts:63 | Interactive query preview can truncate without a continuation token | VIOLATION | Removed the separate 100-row and 96 KB preview ceilings. The shared resource budget is listed below. |
| features/extensions/src/adapters/plugins/contributions.ts:24 | UI resource hashing refuses resources over 256 KiB | VIOLATION | Removed the size rejection from resource hashing. |
| apps/desktop/src/main/commands/mcp.ts:276 | Internal dispatch rejects unauthenticated callers and mismatched run tokens | REAL-SECURITY | Keep |
| features/extensions/src/adapters/plugins/agent-packages.ts:38 | Plugin lifecycle verifies archive integrity | OWNER-DECIDE | Preserve pending owner decision |
| features/extensions/src/adapters/plugins/agent-packages.ts:53 | Stdio setup refuses arbitrary environment injection | REAL-SECURITY | Keep |
| packages/commands/src/index.ts:400 | Registry obtains approval for protected calls | ALLOWED-approval | Keep approval behavior for spend, posting, sending, and deletion |
| apps/desktop/src/main/composition/diagnostics/index.ts:24 | AI tracing requires opt-in | ALLOWED-consent | Keep opt-in |
| docs/PLAN.md:69 | Plan prescribes curated tool exposure and explicit grants | VIOLATION | State current owner policy |
| packages/contracts/src/plugin-ui.ts:21 | Unknown UI manifest and contribution fields reject the whole plugin | VIOLATION | Strip unknown manifest fields and retain validation of digests and known fields |
| features/extensions/src/adapters/plugins/search-index.ts:31 | Distinct plugin IDs with the same display name disappear from search and direct lookup | VIOLATION | List by identity |
| packages/contracts/src/mcp-catalog.ts:1 | MCP catalogs over 512 tools, 1 MiB, or with long descriptions fail refresh | VIOLATION | Removed the old 512-tool, 1 MiB and 2,048-character ceilings by raising the shared catalog limits. The remaining resource budget is listed below. |
| features/extensions/src/adapters/plugins/package-file.ts:13 | Installed package file preview refuses files over 256 KiB | VIOLATION | Removed the file-size rejection. Regular-file and containment checks still apply. |
| features/extensions/src/adapters/plugins/retired.ts:2 | FFmpeg Transcode is intentionally retired and hidden | VIOLATION | Removed the FFmpeg Transcode exclusion from installation, discovery, registry lookup, restore and packaging. |
| features/extensions/src/adapters/plugins/scoped-controls.ts:87 | Targets need a separate grant and can be restricted by run | VIOLATION | Outstanding. Target grants and the run check still block invocation. |
| apps/desktop/src/main/desktop-agent-turn-policy.ts:299 | Some engine profiles force browser control off and block external writes | VIOLATION | Outstanding. The turn planner still imposes browser and external-write restrictions. |
| features/extensions/src/adapters/plugins/archive.ts | ZIP path traversal and aliases are rejected | REAL-SECURITY | Keep |
| features/extensions/src/adapters/plugins/package-file.ts:7 | Package-preview paths resolve inside the installed root | OWNER-DECIDE | Preserve path containment under the December 20 owner decision |
| packages/contracts/src/plugin-page.ts:36 | Plugin page definitions require an artifact digest | OWNER-DECIDE | Preserve pending owner decision |
| docs/PLAN.md:71 | External credentials remain scoped to their host session | ALLOWED-secrets | Keep |
| packages/contracts/src/plugin-contributions.ts:48 | Unknown fields in feature declarations reject the plugin | VIOLATION | Strip unknown fields while validating the declared controls and URLs |
| features/extensions/src/adapters/plugins/bundled-stdio.ts:12 | Unknown managed stdio descriptor fields prevent the server from registering | VIOLATION | Strip unknown fields and retain the OAuth and bundled-script checks |
| features/extensions/src/tools/plugins/invoke.ts:62 | Direct plugin reads require a bundled server and a DIFM chat-tool declaration | VIOLATION | Outstanding. The direct-read route still requires a bundled plugin and a chat-tool declaration. |
| features/extensions/src/tools/plugins/catalog.ts:74 | Install and enable commands require approval cards | VIOLATION | Removed the enable and disable approval. The staged install review remains outstanding and is coupled to the archive revision binding. |

| features/extensions/src/adapters/plugins/archive.ts:40 | ZIP special entries and extraction budgets protect the unpacker | OWNER-DECIDE | Preserve pending owner decision |
| features/extensions/src/adapters/plugins/regular-packages.ts:33 | The runtime has no isolated execution binding for downloaded executable site plugins | OWNER-DECIDE | Preserve the execution boundary pending owner decision |
| features/views-design/src/adapters/views/plugin-page-runtime.ts:67 | Plugin frame mounts bind to the verified artifact revision | OWNER-DECIDE | Preserve the revision check pending owner decision |
| packages/contracts/src/mcp-catalog.ts:1 | The remaining catalog byte, depth and count budgets bound transport processing | OWNER-DECIDE | Preserve the larger resource budgets pending owner decision |
| packages/sheets/src/adapters/duckdb.ts:63 | The shared sheet result budget bounds row materialization | OWNER-DECIDE | Preserve the shared resource budget pending owner decision |
| apps/desktop/src/main/commands/mcp.ts:96 | Renderer-only registry routes can include private settings and credentials | OWNER-DECIDE | Preserve renderer-only routing pending route-by-route owner review |
| features/extensions/src/tools/plugins/catalog.ts:74 | Staged install revision binds the reviewed archive and digest | OWNER-DECIDE | Preserve archive integrity while deciding how to separate it from the install approval |
| apps/desktop/src/main/desktop-chat-main.ts:107 | The explicit AINSEP eval fixture binds a test override | OWNER-DECIDE | Preserve the fixture override pending owner decision |

The bundled and installed defaults apply to new records. Existing records keep their stored enablement because the database does not distinguish an old default from an explicit user choice. Jini 0.7.33's installed tool-manifest reader already reads `purpose` and `metadata` in `@jini-ai/agent-plugins/lifecycle`. The strict schemas fixed here were in DIFM.

The focused scenarios ran on the original implementations before fixes. The baseline had 11 passes and 9 failures across 20 tests. The branch passed all 20. The staged install behavior test checks that new packages start enabled and still verifies explicit disabling, re-enabling, and removal. The skill-import behavior test now checks that an imported skill starts enabled while its capability grants remain empty. The two display-name deduplication tests were replaced with a search and lookup regression for both distinct IDs.

## Owner decision on approvals and local access

| Path:line | What it controls | Class | Action |
| --- | --- | --- | --- |
| features/chat/src/tools/chat-commands.ts:60 | Agent responses to chat approval cards | TEST-ONLY | `DIFM_TEST_AGENT_SELF_APPROVE=1` enables same-run responses. The default requires the owner. |
| apps/desktop/src/main/commands/service.ts:172 | Agent responses to workspace approval cards | TEST-ONLY | The same switch enables same-run responses. The approval queue still opens. |
| apps/desktop/src/main/local-access.ts:35 | Agent commands to open and lock local API and MCP access | VIOLATION | Removed the extra approval for opening access. Both modes are callable by the agent. |
| apps/desktop/src/main/local-access.ts:28 | The raw local MCP bearer token | ALLOWED-secrets | Return it only to the trusted user renderer. |
| apps/desktop/src/main/adapters/public-web.ts:35 | Public HTTP SSRF protection | OWNER-DECIDE | Preserve public-address validation for outbound requests. |
