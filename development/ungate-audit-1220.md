# DIFM gate audit, December 20

Baseline: origin/main at `6b8b6f541310258fa00eee70723e734978f52c58`. Locations below refer to the baseline.

| Path:line | What it blocks | Class | Action |
| --- | --- | --- | --- |
| features/extensions/src/adapters/plugins/bundled-catalog.ts:20 | One unknown catalog field rejects all bundled entries | VIOLATION | Strip unknown fields and validate known fields |
| features/extensions/src/adapters/plugins/bundled-catalog.ts:19 | Bundled entries with no enablement field start disabled | VIOLATION | Default both entry forms to enabled |
| plugins/agent/catalog.json:38 | Jev starts disabled | VIOLATION | Use the enabled default |
| features/extensions/src/adapters/plugins/registry.ts:38 | New plugin installs start disabled | VIOLATION | Default new installs to enabled and preserve stored user settings |
| features/extensions/src/adapters/plugins/package-install.ts:110 | Imported skills with capability declarations are disabled automatically | VIOLATION | Use the install default |
| apps/desktop/src/main/commands/mcp.ts:44 | Task, scheduled, and phone sessions see only an app-selected command profile | UNSURE | Identify caller authentication and turn-context dependencies before changing access |
| features/extensions/src/adapters/external-mcp.ts:63 | Remote tools require grants before they can run | UNSURE | Trace approval risk classification and live session identity checks before changing grants |
| features/extensions/src/adapters/plugins/regular-packages.ts:35 | Tier checks restrict regular plugin installs to declarative packages | UNSURE | Verify how higher tiers isolate executable contributions |
| features/views-design/src/adapters/views/plugin-page-runtime.ts | Trust classes limit executable plugin UI | UNSURE | Trace isolation boundaries and distinguish trust labels from integrity checks |
| packages/sheets/src/limits.ts:11 | Saving an analytical query refuses more than 1,000 rows | VIOLATION | Raise the save limit, retaining DuckDB external-access protection |
| packages/sheets/src/adapters/duckdb.ts:63 | Saved queries reject output beyond 1 MB | VIOLATION | Raise the saved-result budget to 10 MB |
| packages/sheets/src/adapters/duckdb.ts:63 | Interactive query preview can truncate without a continuation token | UNSURE | Verify continuation design and memory use before changing the preview |
| features/extensions/src/adapters/plugins/contributions.ts:24 | UI resource hashing refuses resources over 256 KiB | UNSURE | Trace renderer and archive limits before lifting the resource ceiling |
| apps/desktop/src/main/commands/mcp.ts:276 | Internal dispatch rejects unauthenticated callers and mismatched run tokens | REAL-SECURITY | Keep |
| features/extensions/src/adapters/plugins/agent-packages.ts:38 | Plugin lifecycle verifies archive integrity | REAL-SECURITY | Keep |
| features/extensions/src/adapters/plugins/agent-packages.ts:53 | Stdio setup refuses arbitrary environment injection | REAL-SECURITY | Keep |
| packages/commands/src/index.ts:400 | Registry obtains approval for protected calls | ALLOWED-approval | Keep approval behavior for spend, posting, sending, and deletion |
| apps/desktop/src/main/composition/diagnostics/index.ts:24 | AI tracing requires opt-in | ALLOWED-consent | Keep opt-in |
| docs/PLAN.md:69 | Plan prescribes curated tool exposure and explicit grants | VIOLATION | State current owner policy |
| packages/contracts/src/plugin-ui.ts:21 | Unknown UI manifest and contribution fields reject the whole plugin | VIOLATION | Strip unknown manifest fields and retain validation of digests and known fields |
| features/extensions/src/adapters/plugins/search-index.ts:31 | Distinct plugin IDs with the same display name disappear from search and direct lookup | VIOLATION | List by identity |
| packages/contracts/src/mcp-catalog.ts:1 | MCP catalogs over 512 tools, 1 MiB, or with long descriptions fail refresh | UNSURE | Verify transport paging and stored catalog budgets together |
| features/extensions/src/adapters/plugins/package-file.ts:13 | Installed package file preview refuses files over 256 KiB | UNSURE | Verify Jini file paging and renderer integration before changing the return contract |
| features/extensions/src/adapters/plugins/retired.ts:2 | FFmpeg Transcode is intentionally retired and hidden | UNSURE | Preserve the prior explicit product removal pending confirmation |
| features/extensions/src/adapters/plugins/scoped-controls.ts:87 | Targets need a separate grant and can be restricted by run | UNSURE | Identify action types and preserve per-call approval for protected effects |
| apps/desktop/src/main/desktop-agent-turn-policy.ts:299 | Some engine profiles force browser control off and block external writes | UNSURE | Differentiate host readiness, approval routing, and policy gating |
| features/extensions/src/adapters/plugins/archive.ts | ZIP paths, aliases and special entries are rejected | REAL-SECURITY | Keep |
| features/extensions/src/adapters/plugins/package-file.ts:7 | Package-preview paths resolve inside the installed root | REAL-SECURITY | Keep |
| packages/contracts/src/plugin-page.ts:36 | Plugin page definitions require an artifact digest | REAL-SECURITY | Keep |
| docs/PLAN.md:71 | External credentials remain scoped to their host session | ALLOWED-secrets | Keep |
| packages/contracts/src/plugin-contributions.ts:48 | Unknown fields in feature declarations reject the plugin | VIOLATION | Strip unknown fields while validating the declared controls and URLs |
| features/extensions/src/adapters/plugins/bundled-stdio.ts:12 | Unknown managed stdio descriptor fields prevent the server from registering | VIOLATION | Strip unknown fields and retain the OAuth and bundled-script checks |

| features/extensions/src/tools/plugins/invoke.ts:62 | Direct plugin reads require a bundled server and a DIFM chat-tool declaration | UNSURE | Separate catalog exposure from read versus spend classification and vault credential binding |
| features/extensions/src/tools/plugins/catalog.ts:74 | Install and enable commands require approval cards | UNSURE | Separate exact archive review and executable-code containment from operation approval |

The bundled and installed defaults apply to new records. Existing records keep their stored enablement because the database does not distinguish an old default from an explicit user choice. Jini 0.7.33's installed tool-manifest reader already reads `purpose` and `metadata` in `@jini-ai/agent-plugins/lifecycle`. The strict schemas fixed here were in DIFM.

The focused scenarios ran on the original implementations before fixes. The baseline had 11 passes and 9 failures across 20 tests. The branch passed all 20. The staged install behavior test checks that new packages start enabled and still verifies explicit disabling, re-enabling, and removal. The skill-import behavior test now checks that an imported skill starts enabled while its capability grants remain empty. The two display-name deduplication tests were replaced with a search and lookup regression for both distinct IDs.
