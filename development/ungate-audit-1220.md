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
| packages/sheets/src/adapters/duckdb.ts:63 | Query previews and saves truncate at a byte limit | UNSURE | Verify preview continuation and memory use before changing budgets |
| features/extensions/src/adapters/plugins/contributions.ts:24 | UI resource hashing refuses resources over 256 KiB | UNSURE | Trace renderer and archive limits before lifting the resource ceiling |
| apps/desktop/src/main/commands/mcp.ts:276 | Internal dispatch rejects unauthenticated callers and mismatched run tokens | REAL-SECURITY | Keep |
| features/extensions/src/adapters/plugins/agent-packages.ts:38 | Plugin lifecycle verifies archive integrity | REAL-SECURITY | Keep |
| features/extensions/src/adapters/plugins/agent-packages.ts:53 | Stdio setup refuses arbitrary environment injection | REAL-SECURITY | Keep |
| packages/commands/src/index.ts:400 | Registry obtains approval for protected calls | ALLOWED-approval | Keep approval behavior for spend, posting, sending, and deletion |
| apps/desktop/src/main/composition/diagnostics/index.ts:24 | AI tracing requires opt-in | ALLOWED-consent | Keep opt-in |
| docs/PLAN.md:69 | Plan prescribes curated tool exposure and explicit grants | VIOLATION | State current owner policy |
