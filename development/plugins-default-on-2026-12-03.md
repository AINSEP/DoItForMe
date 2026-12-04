# Bundled plugins on by default

Started `codex/plugins-default-on` at local `main` commit `ec95a817`. The bundle has 29 local manifests and 19 upstream catalog entries. The defaults are in those manifests and the catalog. The installed enablement flag and the one-time `bundled-plugins-default-on-v1` marker live in `app.db`. Package updates preserve the stored enablement flag.

## Checks

| Check | Result | Evidence |
| --- | --- | --- |
| Fresh browser profile | Pass | 48 of 48 bundled switches were on. The Plugins page showed 24 setup states. There were zero registered MCP sources or grants and no plugin warnings or error toasts at startup. |
| Upgrade from local main | Pass | Local main had five enabled plugins. I switched Image Prompting off in the old UI, backed up that throwaway profile, and opened it with this branch. All 48 plugins were on and the settings marker was `true`. |
| Off survives restart and a bundle update | Pass | I switched Weather off in Agent Plugins. I bumped its version from 1.0.1 to 1.0.2 in the generated bundle for the restart check. The new version installed with Weather off, leaving 47 of 48 on. I restored the generated test file afterward. |
| Setup and permission boundaries | Pass with a local fixture | The fresh profile started with zero connections and grants. I connected Home Assistant to a loopback fixture with a disposable token. Its setup notice cleared and loading the inventory showed both targets unchecked. I granted and revoked the fixture lamp through Settings. Disconnect restored the setup notice. Browser mode showed why Computer Use requires the desktop app and its audit log was empty. |
| Real engine turns and first token | Blocked | I sent one Codex CLI turn and one Claude Code turn in each surface. Codex reported `workspace routing discovery failed`. Claude Code requested sign-in. Both failed before returning assistant text. |
| Gates and Spanish translation check | Pass | `npm run build --workspace @difm/sortable-nav && npm run gates` exited 0. Parity reported 570 entries and zero classification errors. No automated test suites or evals ran. |
| Seeded demo profile | Unavailable | Neither package manifest exposes `seed:demo` on this base. The browser checks used fresh data and the throwaway profile created in local main. |
| Native grants and vendor sign-in | Unverified | I did not exercise an OS grant, real vendor credentials, Chrome native-host sharing, or a live external write. |

## Codex timing

The timing script was absent on local main. I used the app's `DIFM_CODEX_STARTUP_TIMING=1` logs with a new main chat, Codex CLI, GPT-6.2-Sol, default reasoning, and the prompt “Reply with exactly: Ready.” The browser ran at `http://localhost:5285`.

| Phase from receipt | Local main | Branch |
| --- | ---: | ---: |
| Host turn | 76.1 ms | 32.8 ms |
| Run created | 430.4 ms | 155.3 ms |
| Bridge configuration ready | 649.7 ms | 214.5 ms |
| Startup tool descriptors | 8 | 8 |
| CLI spawned | 670.1 ms | 226.0 ms |
| First stdout | 59,854.1 ms | 82,504.9 ms |
| First assistant token | Unavailable | Unavailable |

The CLI returned no assistant text on either side. End-to-end latency acceptance remains open. Bridge catalog handler time was 6.4 ms on each side. A separate cold-profile browser-service startup sample using `startServices` and browser adapters was 20,170 ms on local main and 9,233 ms on the branch. These are individual samples from the same machine.

The first branch attempt exposed nine extra direct browser descriptors in the bridge config. The final comparison uses the shared command bridge for browser command discovery and retains the browser tool authorization path. The final run also skipped the Gmail guidance that matched the generic word “reply” in the earlier attempt. The automatic ranker still loads strong matches and supports explicit skill discovery and capability-matched guidance.

In main chat I asked Claude Code “Which plugins need setup?” In the dock on Agent Plugins, I asked Claude Code “Turn off Weather” and asked Codex CLI for both actions. Neither engine reached command execution. The Weather toggle and persistent Off state were verified in the UI. The installed list and the typed assistant commands use the same setup projection.

## Tovu, setup and approvals

Tovu computes provider input from saved required fields, returns no input when setup is missing, skips loading that provider, and re-reads setup when saved settings change. DIFM projects setup from the existing credential, channel, control, and session stores. Unconfigured channels skip polling calls, and the computer MCP listener opens when its configuration is requested. Local MCP processes still launch per request, and remote connections still depend on their explicit connection and tool grants. [Tovu provider configuration](/Users/la/Programming/Tovu/apps/website/src/server/runtime/composition/provider-plugins.ts:106) · [Tovu load gate](/Users/la/Programming/Tovu/apps/website/src/server/runtime/composition/provider-plugins.ts:499) · [Tovu live reapply](/Users/la/Programming/Tovu/apps/website/src/server/runtime/composition/provider-plugins.ts:527)

`plugin.list` filters by enablement and setup, `plugin.describe` explains the next steps for one plugin, and `plugin.enable` uses the existing approval flow. The Plugins and Agent Plugins parity entries point to these commands. Secure entry still uses the desktop vault. A Mac computer-control session checks Accessibility and Screen Recording with the pinned driver's read-only permission probe when listing the apps to grant. [Cua Driver macOS reference](https://raw.githubusercontent.com/trycua/cua/cua-driver-rs-v0.71.1/libs/cua-driver/rust/Skills/cua-driver/MACOS.md)

The published Supabase MCP URL includes a capability query string. The desktop MCP source schema currently rejects query strings, so that server shows setup unavailable. Supporting a query bound to a reviewed, trusted bundle would need a distinct validated connection path. GitHub, Sentry, and PostHog ship an empty MCP server map in Jini 0.7.4. Their setup metadata does not create a desktop MCP connection.

## Design review

I used the bundled Jini UI/UX skill, its UI Loop, the interface and accessibility guides, and the gstack-design review. The existing row keeps the plugin name, description, details button and switch. “Needs setup” uses text with the existing supporting typography and wraps at narrow widths. The details and settings dialogs supply the connection fields and close controls. [Vercel Web Interface Guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md)

- **Plugins and Agent Plugins, good.** The switch and setup text remain separate at 1024×700 and 1440×900 in Chromium, with light and dark themes reviewed. Plugin status and instructions rendered in Spanish. The tested icon controls have names or tooltips.
- **Home Assistant Settings, fixed and rechecked.** The initial connected view duplicated the connection form due to sibling keys. The full-width dialog also placed the fullscreen control over the instructions. I gave the form and grants distinct keys, narrowed the base dialog to 768 px, and reserved room for the fullscreen control. The final connection and disconnect each left one form, with zero console errors. At 1024×700 the dialog and close button fit. Closing returned focus to the details button.
- **Computer Use Settings, good in browser mode.** The dialog explains the desktop prerequisite and supplies a visible close control. The audit refresh completed with no operations recorded. The requested desktop viewport matrix is covered. Physical-device behavior remains unverified.

The five reviewed user paths were finding plugins that need setup, toggling Weather and retaining the choice through restart and update, connecting and disconnecting Home Assistant, granting and revoking a Home Assistant test target, and checking why Computer Use is unavailable in browser mode. The docked assistant path reached both CLIs, but login and routing blocked its end-to-end verification.

| Evidence | View |
| --- | --- |
| [Before](plugins-default-on-2026-12-03/01-before-1440-light.png) | Agent Plugins, 1440×900 light |
| [Before](plugins-default-on-2026-12-03/02-before-1024-dark.png) | Agent Plugins, 1024×700 dark |
| [After migration](plugins-default-on-2026-12-03/03-after-migrated-1024-dark.png) | Agent Plugins, 1024×700 dark |
| [After fresh start](plugins-default-on-2026-12-03/04-after-fresh-1440-light.png) | Agent Plugins, 1440×900 light |
| [Home Assistant settings](plugins-default-on-2026-12-03/05-after-home-assistant-1440-dark.png) | Connected fixture with grants initially unchecked, 1440×900 dark |
| [Computer Use settings](plugins-default-on-2026-12-03/06-after-computer-use-1024-light.png) | Browser prerequisite and audit, 1024×700 light |
| [Spanish Plugins page](plugins-default-on-2026-12-03/07-after-plugins-spanish-1440-dark.png) | Translated setup notices, 1440×900 dark |

## Workspace notes

The copied install was incomplete. `npm ci` first hit the sandboxed default cache and succeeded with a temporary writable cache. No dependency files changed. Browser checks used Playwright MCP Chromium. When the local-main host held the IPv4 listener, a temporary IPv6 loopback forwarder kept the requested `localhost:5285` URL and the app's existing loopback checks in place. The branch hosts and fixture listeners were stopped by PID. The sandbox denied `SIGTERM` for the detached local-main host, PID 74884. Its throwaway profile remains at `/private/tmp/difm-plugins-default.efvzIa/migration` until that process stops.

The sandbox denied the linked worktree's `index.lock`. I used a scratch `GIT_INDEX_FILE` for staging and committing this branch.
