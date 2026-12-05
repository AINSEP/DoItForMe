> **Codex Cloud run.** You are in the cloud, so the "no local checks" rule does not apply here: run `npm run gates` (plus playbook/translation/coverage checks the brief names). Still no `npm test`/vitest/e2e. Open a PR against `main` when done, with a short report in `development/`.

Base: the pushed branch `codex/watch-feeds` (WIP commit 2550374c, unchecked). Continue on it: finish the brief, then gates.

# Job: watch-feeds (DIFM, lane-a, branch codex/watch-feeds, base = local main). Make "watch X and notify me about new posts" actually work

Owner test, Dec 4, in the desktop app on Codex: "Watch reddit.com/r/codex: every 30 minutes check for new posts and send me a desktop notification with the titles of any new ones. Run it once now."

Result, grade F:
- The AI used 21 tools, then said "Reddit's feed requests failed, and the app has no Reddit feed reader". It created NO schedule and sent only an empty test notification.
- The Mac banner itself works: notifications_outbox showed desktop|delivered.

## Build (generic; no Reddit-only code in core)
1. **A generic feed/page reader the AI can use.**
   - Read RSS/Atom and JSON feeds with a normal desktop User-Agent. For Reddit, https://www.reddit.com/r/<sub>/new/.rss works without login; use old.reddit/JSON only as fallbacks.
   - Read failure → a clear error that names the next step: retry the RSS form, or read it in the user's Chrome (Claude in Chrome on Claude Code, the DIFM extension `tab.*` on Codex/agy, per the chrome-only routing).
   - Site-specific hints (Reddit RSS, X needs a logged-in browser) go in plugin guidance or the difm-playbook, not in core.
2. **Watches: "notify only on NEW items".**
   - A schedule can carry a watch: source URL or feed, match rule (optional keywords), and seen-item state (GUIDs/links), so only unseen items notify.
   - Model-free when the source is a feed: no engine run needed per check. The first run sets the baseline; it notifies with the current top N only if the user said "run it now".
   - Severity is set per watch (normal / urgent). The notification shows titles plus links; clicking opens the post. Use the existing notifications_outbox and channels.
   - Typed registry commands with parity entries: watch.create / list / update / pause / delete / run_now. Page context so the AI can see and manage watches. Add a Watches view inside Schedules (match the existing style; no new design).
3. **The AI must not give up.** When a source fails, the AI still creates the watch (or asks one question) and explains plainly. Add this to the difm-playbook "Watches & alerts" page, with the example "watch r/codex" and "alert me when @thsottiaux (Tibo, OpenAI) posts about a Codex reset", which needs a logged-in browser for X.
4. **Notifications default ON, and the AI can help with OS permission.**
   - Desktop banners on by default (check the current default and prefs).
   - Add a read command that returns the OS notification permission or status where Electron exposes it, plus a command that opens the OS notification settings for the app. macOS: x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=<bundle id>; Windows: ms-settings:notifications.
   - Granting OS permission is human-only. The AI explains the one click and opens the pane. Add this to the difm-playbook.

## Check
- Gates pass, plus the translation check, `npm run playbook:check` and the coverage check.
- A browser-mode hand-check on its own port (not 5176/5178/5290/5300/9411, throwaway data dir): create a watch for https://www.reddit.com/r/codex/new/.rss through the UI AND through chat on real Codex. "Run now" must deliver a notification listing real post titles. A second run_now must deliver nothing new (dedupe).
- Report in development/watch-feeds-2026-12-04.md, graded with the quality bar. No other evals or journeys.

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
