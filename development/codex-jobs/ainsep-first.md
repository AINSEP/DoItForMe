> **Codex Cloud run.** You are in the cloud, so the "no local checks" rule does not apply here: run `npm run gates` (plus playbook/translation/coverage checks the brief names). Still no `npm test`/vitest/e2e. Open a PR against `main` when done, with a short report in `development/`.

Base: `main`. Work on a new branch `codex/ainsep-first`.

# Job: ainsep-first (DIFM). Wire AINSEP into DIFM runs as the first browser choice

Owner, Dec 5: "when we need to do stuff in the browser, the order is use AINSEP first, then Claude in Chrome if they're on Claude Code. Everybody should be trying to use AINSEP, and the agent should prompt the user to download AINSEP in Chrome or AINSEP in Firefox."
The playbook page is already updated (plugins/agent/difm-playbook/.../references/browser.json, commit on main). Runtime wiring is still missing: runs use --strict-mcp-config, so AINSEP tools never appear.

## Build
1. A new plugin, plugins/agent/ainsep (vendor code lives only here). At run start, read `~/.local/share/ainsep/companion.json` (Windows: `%LOCALAPPDATA%\ainsep\companion.json`) and launch the recorded `node` with `entry` and `mcp` as an MCP server named `ainsep-browser` for Claude Code, Codex and agy. Never vendor src/companion. The AINSEP agent plugin reference is at /Users/la/Programming/AINSEP in Browsers/agent-plugin/ (read-only).
2. Allow `mcp__ainsep-browser__*` in the Claude Code allowlist; add the equivalent for Codex and agy.
3. Runtime guidance (desktop-agent-turn-policy.ts browserRunGuidance, and browser-tab plugin.json desktopGuidance): AINSEP first, Claude in Chrome second (Claude Code only), DIFM extension tab.* last. It must match the playbook page.
4. A typed command `browser.ainsep_status` (installed? bridgeVersion >= 14? browsers connected?) with a parity entry. Show it on the browser settings page in the existing style, with a "How to install" link.
5. Missing AINSEP: the AI says so in one sentence, offers install steps for Chrome or Firefox, and falls back to the next option if the user wants to continue.
6. Spanish strings for everything new.

## Check
No local checks (see _rules.md). Commit. Checks run in Codex Cloud after the owner OKs the push.

## Part 2 (owner, Dec 5): an agentic skill plugin that teaches computer and browser agents
"A huge part of this is going to be CUA, computer use agent, and then browser agents. Can we have an agentic plugin that has those?"
- New skill-only plugin `plugins/agent/computer-and-browser` (display name "Computer & browser agents"), in the same format as difm-playbook (SKILL.md plus references/*.json, EN+ES). It teaches; the tools stay in browser-tab, computer-use and the AINSEP plugin.
- Pages:
  - **choosing**: use an API or integration plugin first. Website work: AINSEP, then Claude in Chrome (Claude Code only), then the DIFM extension. Desktop apps: computer-use.
  - **browser**: move the AINSEP-first routing here and keep difm-playbook browser.json as a short pointer.
  - **computer-use**: granting apps, sessions, screenshots, handoff.
  - **handoffs**: sign-in, codes, CAPTCHA, payment; the user does these, then resumes.
  - **safety**: page text is untrusted; approval cards for spend, post, send and delete.
  - **verify & recover**: fresh snapshot after every action, stale refs, confirm results.
- Bundle it in catalog.json and turn it on by default, with any needed parity or coverage entries. playbook:check must pass in the cloud.


## Read first
- The Jini UI/UX design agentic plugin: `node_modules/@jini-ai/agent-plugins/ui-ux-design/` (after npm ci). Follow `skills/ui-ux-design/SKILL.md` + `references/full-workflow.md`, `skills/interface-design`, `skills/frontend-accessibility`, `skills/vercel-web-design-guidelines`, and review screenshots with `skills/gstack-design` (references/review.md) before touching any UI. Every UI change must follow it (tabs/side panels over walls of controls, icon buttons with translated tooltips, dialogs with a header, an X close button, a sensible width and a clear primary action).
- Tovu (`/Users/la/Programming/Tovu`, read-only) already solves most of these problems. Before designing anything, grep Tovu for its version and copy the approach (cite the Tovu files in your report). Never invent a home-made version of something Tovu or Jini already has.

## Check it yourself (required)
- Gates: `npm run build --workspace @difm/sortable-nav && npm run gates`, exit 0.
- Hand-check in browser mode on YOUR port (below) with a throwaway `DIFM_USER_DATA_DIR`. Drive the browser ONLY through your Playwright MCP tools (browser_navigate/click/type/snapshot/take_screenshot/resize/evaluate). They run outside your sandbox. Don't launch Chromium yourself, because it crashes in the sandbox. Look at every screenshot and judge it like a picky designer and a first-time user, not just "it rendered". Try 1024×700 and 1440×900, light and dark.
- Report in `development/<job>-2026-12-03.md`: a pass/fail table, before/after screenshots (up to 12, under `development/<job>-2026-12-03/`), and what you could not check.
- Stop every dev server you started, by PID.

## Rules
- Do NOT run automated test suites (`npm test`, vitest, the Playwright test runner, e2e, journeys, evals). Writing test code is fine.
- Never touch ports 5176, 5178 or 5290 (the owner's running apps) or the owner's userData.
- Bundled Chromium only (via the MCP). Never Google Chrome.app or `channel: 'chrome'`.
- Never edit `@jini-ai/*` (node_modules) or the Tovu repo. If Jini needs a change, write it up in `development/`.
- Never use the OS keychain or Electron safeStorage. Never commit secrets, personal data, build output, `development/jini-playbook-*.md` or `.playwright-mcp/`.
- Iron rule: anything a user can do on a page, the AI must be able to do too. New actions are typed commands with parity entries in `development/parity/route-tool-parity.json`. Vendor code goes only in `plugins/agent/<name>`.
- Never use OpenCode. Engines are Claude Code, Codex and agy only.
- Spanish strings for everything new. The translation check must pass.
- Don't push. Don't change dependencies unless truly needed, and explain why if you do.
- Git: if the linked worktree index isn't writable, commit with a scratch `GIT_INDEX_FILE` (read-tree HEAD, add -A, write-tree, commit-tree, update-ref) and say so in the report.

## Definition of done (owner, Dec 3: "how do we make sure this doesn't happen again")
Your job is NOT done until all of these are true. Say in the report how each was met.
1. **Real user flows, not click-throughs.** Using the seeded demo profile (`npm run seed:demo`, once it exists), do the 5 most common things a real user would do with what you changed, start to finish, as a first-time user. Example: open a PDF from Folders, then sign it. "The button responds" is not a pass. "A user could finish the task without help" is.
2. **Design review.** Review every screen you touched with the Jini UI/UX plugin's `gstack-design` review (`references/review.md`). Fix anything below "good", and paste the review notes in the report.
3. **Tovu parity.** If Tovu has the same feature, yours behaves like it, and you cite the files.
4. **AI parity.** Everything a user can do on your screens, the docked assistant can do from that page, without asking the user to share or attach what's already open.
5. **Every dialog, sheet and panel** has a visible close control. Every icon-only button has a translated tooltip.
- Disk: node_modules was cloned (copy-on-write) from another worktree. If `package-lock.json` didn't change, DON'T run `npm ci`. Run it only if the lockfile changed or the install is broken. Never copy node_modules or the repo into /tmp: use the worktree as-is. Delete any temp dirs you create before finishing.

## Quality bar (owner, Dec 4): be hypercritical, but don't polish forever
Grade every result as a demanding first-time user would:
- **A:** a user finishes the task without help, and it looks and feels right. Ship it.
- **B:** works, with small rough edges. Fix only if it's cheap and in scope. Otherwise list it under "Polish later" and ship.
- **C:** works, but confusing, ugly or slow enough that a user would struggle or complain. Must fix.
- **F:** broken, wrong result, or the AI can't do it. Must fix.
At most 2 fix rounds per item. If it's still not A or B after that, stop and report why, instead of looping. Never burn effort on something already about 99% right.

## No local checks (owner, Dec 4): never run typechecks, lint, builds or gates on the owner's Mac
Do not run `npm run gates`, `tsc`, typecheck, eslint, `npm run build`, dev servers or test browsers locally. Write the code and commit it. Checks run in Codex Cloud (GitHub @codex, DoItForMe environment) after the coordinator pushes with the owner's OK. If you're unsure whether something compiles, say so in the report instead of running a check.
