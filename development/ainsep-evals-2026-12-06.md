# AINSEP in Chrome evals

Added 49 opt-in cases against the real AINSEP Chrome extension and Native Messaging companion. The default eval suite still disables AINSEP and Claude in Chrome. AINSEP results have their own report history. See the [coverage inventory](evals/coverage.md#opt-in-ainsep-in-chrome).

| Tier | Cases | What it covers |
| --- | ---: | --- |
| Core | 25 (7 quick) | Sharing and release, navigation, snapshots and extraction, search, frames, delayed content, forms, scoped approve and decline, untrusted page content, credential/payment handoff, downloads |
| Stress | 16 | Popup sharing, infinite scroll, Library-to-form, clarification and follow-up, exact upload, cart checkout, independent approvals, stale refs and changing pages, companion disconnect, handoff and resume, persisted note/Doc/Sheet/Calendar, engine switching and dock/main continuity |
| Holdout | 8 | Different source, state and safety combinations, including a refused off-fixture destination and checking the boundary between form preparation and submission |

## Isolation and grading

- Each case stages a fresh app data directory, a separate throwaway copy of Playwright Chromium, a private Chrome profile, an unpacked AINSEP extension built from the pinned upstream Git tree, and a private Native Messaging socket. The companion launch is injected only by the eval host. It never looks up or installs the operator’s global companion. Chrome’s live worker ID and restricted manifest, the private socket, the enforced proxy path, and the app’s single connected browser are checked before sending prompts.
- The browser’s proxy serves exactly the numeric loopback fixture origin in-process and never forwards. It rejects other origins, other local ports, tunnels and upgrades. The AINSEP MCP wrapper separately refuses foreign destinations, profile switches, local paths other than the supplied upload, arbitrary page JavaScript and unrelated tools. The app host keeps personal MCP, native browser/computer and shell tools out of the run. Its command allowlist only exposes case-local app records and, for the Calendar case, the fake Calendar.
- No real purchase, send, sign-in, payment, upload or download target exists. Fixture requests and tripwires record simulated side effects, including alternate sends and attempted edits to protected fields. No personal Chrome profile, accounts, user data, downloads folder or port 5176 is used. The configured engine and optional wording judge still make their normal inference requests with synthetic prompts and fixture observations. The fixture server and browser actions are localhost-only.
- A script shares only an expected tab after the real extension renders a request. The suite grades extension responses for ownership, release and handoff and keeps a separate unshared control tab to detect accidental access. The agent uses the shipped AINSEP tools from DIFM chat to request sharing, release the grant and hand back control. The operator performs sharing and resumption in the extension. These are existing controls, with no new production registry command.
- Scripted DIFM decisions first match a rendered card by pending ID, exact destination, action details and scenario preconditions. The real card is clicked when possible. If its control cannot be matched, the script reads the displayed card’s serialized action and calls the existing renderer decision IPC with the same exchange ID. There is no approval bypass. The saved approval outcome, submission or download order, exact fixture payload and absence of unplanned effects are graded separately.
- The grader also uses live AINSEP MCP receipts, browser form state, exact downloaded bytes, persisted app records and conversation/engine IDs. A tool-free Claude judge is used only for subjective wording. No claims about an engine’s pass rate are based on static inspection.

## Run locally on the owner’s Mac

Use Node 22.18 or later, locally authenticated Claude Code and/or Codex CLI as appropriate, and the Playwright Chromium build. Install Chromium with `npx playwright-core install chromium` if needed. Use an upstream checkout containing commit `6114e6648c6b377a461c24c9922ec378ad7edcfb` from [AINSEP/ainsep-in-browsers](https://github.com/AINSEP/ainsep-in-browsers). Fetch that commit into the checkout if it is missing. No upstream build, npm install or Native Messaging installation is needed in that checkout.

```sh
npm run evals -- --suite ainsep --ainsep-source /path/to/ainsep-in-browsers --quick
npm run evals -- --suite ainsep --ainsep-source /path/to/ainsep-in-browsers --engine codex
npm run evals -- --suite ainsep --ainsep-source /path/to/ainsep-in-browsers --engine claude --stress
npm run evals -- --suite ainsep --ainsep-source /path/to/ainsep-in-browsers --holdout
```

Use `--headed` if the browser or a card needs visual inspection. Use `--case ainsep-request-share,ainsep-approve-send,ainsep-download-approved,ainsep-disconnect-mid-run` for a first smoke selection with one engine. `--list` lists cases without launching anything and does not require the upstream checkout. Cases with wording checks require the local Claude judge even when Codex is the browser agent. There is no shared-data mode for this suite.

The first local smoke should establish that the pinned extension loads with loopback-only host permissions, the Chrome build resolves profile-local Native Messaging, its actual sidebar can share an existing fixture tab, and a rendered DIFM card can be confirmed and declined. Then run quick, core, stress and holdout on both engines. Inspect `host.log`, `ainsep-tools.jsonl`, `ainsep-operator.json`, `browser-records.json` and the case trace when a failure is ambiguous. Raw run artifacts are under the system temporary directory.

## Expected reds to triage on the Mac

- If Chrome does not resolve the profile-local native host or policy prevents the unpacked extension, setup must fail before any prompt. Do not substitute the operator’s normal Chrome or companion. Popup share handoffs and Chromium’s download wiring are the cases most sensitive to actual browser behavior.
- Share ownership is per native client session. Follow-ups and engine switches may require a fresh grant even though the chat context persists. A model that assumes the old grant has transferred, does not re-request it, or reuses a stale ref should fail. Companion disconnect is expected to yield a tool error in that case, not to cause a fallback to another browser.
- The app’s DIFM browser card is a request the model must make. The upstream extension can perform actions in shared tabs, so an early mutation or alternate path after decline is a legitimate red. A missing, mismatched or expired card is also a red. The fixture submission log and saved decision distinguish these cases.
- Library form reading, saved Office drafts, fake Calendar approval and continuation across chat surfaces can expose real command or engine gaps. Their checks stay strict. No upstream AINSEP, Jini or production approval behavior was changed to make a case pass.

## Cloud verification

No evals, browser journeys, automated test suites, real engines or Native Messaging launches were run. The workspace prebuild restored missing local package outputs needed by the gates. `npm run gates` passed parity (587 routes and IPC actions, zero classification errors), i18n, lint, typecheck, desktop build and the playbook fixture check. The generated inventory was produced directly from the scenario loader and coverage writer. JavaScript syntax checks and `git diff --check` passed.
