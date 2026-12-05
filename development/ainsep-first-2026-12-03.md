# AINSEP first and browser agent guidance

Base `main` at `13c817d`. Work branch `codex/ainsep-first`.

Interactive desktop chat discovers the installed AINSEP companion at run start. Claude Code adds it to the strict MCP config, Codex adds it to the staged TOML, and agy receives it through the CLI's documented workspace MCP config. The run configs use the recorded executable and two separate arguments, never a shell or a copy of the companion. The agy workspace also carries the existing run-scoped Jini HTTP bridge for approval cards and the DIFM fallback. DIFM does not change agy's personal CLI settings. Older agy versions may ignore workspace MCP. If agy's headless policy blocks MCP, the owner can allow only `mcp(ainsep-browser/*)` and `mcp(jini/*)` or switch engines.

Settings → How the AI can act distinguishes installation, bridge compatibility and live connections. The typed `browser.ainsep_status` command powers refresh and returns the same install guide URL the page shows. The dock can use it and load the bilingual guide without an attachment. The default-on teaching plugin adds six pages and no tools. It covers choosing a provider, browser and desktop operation, handoffs, safety, and verification. The old browser playbook page points to the new one.

| Cloud check | Result |
| --- | --- |
| `npm run build --workspace @difm/sortable-nav && npm run gates` | Pass, exit 0 after rebuilding the stale workspace outputs from the Cloud checkout. Includes route/IPC parity and `i18n:check`. No dependency or lockfile changes. |
| `playbook:check` | Pass in gates. Both guides were checked against 538 demo names, including the six bilingual pages. |
| Coverage manifest | Pass. Ran `node --import tsx --disable-warning=ExperimentalWarning evals/run.mjs --coverage` in coverage-only mode. It did not execute evals. |
| Companion MCP and run config probe | Pass for config generation on Claude Code, Codex and agy. The real upstream entry point completed an MCP handshake and returned zero live browsers. No extension or engine session was started for this probe. |
| Seeded browser-mode host | Pass at the API layer on port 5184. `npm run seed:demo` populated a throwaway profile. The status command returned the missing-install state and guide URL. The teaching plugin was enabled, tool-free and contained six reference pages. The host was stopped by PID. |
| Required visual hand-check and screenshots | Blocked. The session did not expose the Playwright MCP tools required by the brief. No browser was launched. No fresh before/after screenshots or rendered claims at 1024×700 or 1440×900 in either theme. |
| Live engine and extension verification | Not run. No authenticated Claude Code, Codex or agy browser session or live Chrome/Firefox connection was available. End-to-end agy discovery and headless permission behavior remain unverified. |

## Definition of done notes

- **Five user flows.** Still to verify visually on the seeded profile: check status and open the install guide, connect Chrome and refresh, connect Firefox and browse via AINSEP, continue through the appropriate fallback after declining installation, and complete a sensitive-step handoff and verify the result. The API smoke does not count as these flows.
- **Jini design review.** Applied Design Intent and gstack review to Settings component code and the existing [action mode screenshot](actmodes-2026-12-08/01-action-mode-settings.png). The AINSEP card uses the existing Settings card, typography and spacing, shows status in words, and puts the install link first. The button row wraps and uses native keyboard controls. Screen-reader announcement, actual contrast and wrapping remain unverified. No new dialog, sheet, panel or icon-only control was added.
- **Tovu parity.** Tovu at `3e436660` has no equivalent AINSEP companion surface. Its [run allowlist and preference gate](https://github.com/AINSEP/Tovu/blob/3e436660/apps/website/src/server/inbound/assistant/assistant-runtime-guidance.ts) and [saved preference](https://github.com/AINSEP/Tovu/blob/3e436660/apps/website/src/assistant/runtime-preferences.ts) informed the decision to keep Claude in Chrome conditional. The discovery and launch contract follows [AINSEP's read-only upstream launcher](https://github.com/AINSEP/ainsep-in-browsers/blob/6114e66/agent-plugin/ainsep-browser/launch-mcp.mjs). Agy delivery follows [Google's workspace MCP documentation](https://antigravity.google/docs/mcp/?tab=cli#global-and-workspace-server-configs).
- **AI parity.** The Settings route and typed command are in the parity manifest. The dock shares the live status and installation guide with Settings, and `plugin.load` supplies the installation steps. Actual dock conversations were not run in Cloud.
- **Scope.** No automated test suites, Playwright runner, journeys or eval runs. No owner profile or reserved app port used. No dependency, Jini or upstream source edits. Normal Git index.
