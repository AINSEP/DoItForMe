# Do It For Me: agent notes

## Shared bugs, lessons and to-dos
Search the private lessons tracker (agents on the owner’s machine have its path) before debugging. Record new bugs, workarounds, gotchas, agent mistakes and to-dos there. Check pending DIFM items and record the fix reference when closing work.

When you fix a bug, save it in the tracker in the same session, before you call it done: `root_cause` (why it happened, not the symptom), `fix` (what changed, with the commit or PR) and `verified_how`. Add `five_whys` when the cause was not obvious, the bug came back, or other apps could have it. If the bug has no row yet, add one. Test failures that are not product defects are not bug rows.

Desktop task manager driven by chat (Electron + React), built on the published `@jini-ai/*` packages.
pnpm workspaces are declared in `pnpm-workspace.yaml`. Use Node 24 or newer and the pnpm version pinned in `package.json`.

## GitHub Actions
- **CI waste rules 1–3 (owner, 2026-12-19).** They apply to every workflow, now and later:
  1. Drop replaced runs. Every workflow has a `concurrency:` group keyed on the branch (`github.head_ref || github.ref_name`), with `cancel-in-progress` on everything except `main`. A run on `main` is never cancelled.
  2. No CI on draft PRs. Jobs skip while `github.event.pull_request.draft == true`, and `ready_for_review` is in the `pull_request` types. Agents and cloud jobs open a **draft** PR, push each unit to it, and run `gh pr ready` when done.
  3. Don't run the same checks twice. Trigger on `pull_request` plus `push` to `main` only, never on pushes to every branch. Heavy jobs (desktop builds, e2e, nightly) run only on a ready PR or on `main`.
  Keep the required check names (`gates`, `tool-coverage`, `test`) when you edit a workflow.
- CI runs `pnpm run gates`, `pnpm run guards:fixtures`, `pnpm test`, and the deterministic tool-coverage behavior tests with a synthetic engine. See [CI checks](development/ci.md).
- Run AI evals in Codex Cloud or through an explicit CI workflow dispatch at the owner’s or coordinator’s request. Push-triggered CI never runs AI evals or demo-script cases. CI does not run scripted journeys or use real engine logins or the owner’s accounts.

## Codex Cloud
- Before every push, run `pnpm run check:quick` (Oxlint + tsrs on changed files, about 300 MB, a few seconds). Never run full lint, typecheck or gates on the owner's Mac; CI runs them.
- Setup script: `bash scripts/codex-cloud-setup.sh` (headless libraries, pinned dependencies and Chromium, and the browser host build).
- Gates: `pnpm run gates` (lint + typecheck + build).
- Do NOT run automated test suites (`pnpm test`, vitest, Playwright test runner, e2e). Verify with gates plus a browser-mode hand-check.
- Exception: run AI evals in Codex Cloud only when the owner or coordinator asks. Use [the external-driver setup](development/codex-cloud.md) and keep 15–30 compatible multi-turn cases in one batch session.
- Exception: scripted browser journeys (`pnpm run journeys`) run only when the owner or coordinator asks. Never in CI, in Codex Cloud, or automatically.
- Hand-check: `pnpm run dev` in browser mode on its own port (never 5176) with a throwaway data dir, base URL `http://localhost:<port>` (127.0.0.1 returns 403). Open every modal, click every button, fill every field. Use Playwright's bundled Chromium, never the owner's Google Chrome.app or `channel: 'chrome'`.
- Electron in the cloud: wrap launches in `xvfb-run -a`, and always use a temp `--user-data-dir`.
- Can't be tested in the cloud: macOS/Windows packaging and signing, the Chrome native host, real engine logins (Claude Code, Codex, agy), and anything that needs the owner's accounts.

## Rules
- Expose plugins and tools without caller, agent, child, surface, tier or role filters or allowlists. Features default on. Require approval cards before spending, posting or publishing, sending, and deleting. Obtain consent before tracking or telemetry. Keep owner-route authentication, credential isolation from agent child processes, path-traversal protections, SSRF protections, and redaction. Record other safeguards as OWNER-DECIDE and preserve them until the owner rules.
- Jini first (owner rule, 2026-12-19): before adding a connector or integration, file reader, spreadsheet/CSV code, scheduler, plugin host or RPC server, MCP bridge, chart, voice or push-to-talk code, or a UI primitive, check the `@jini-ai/*` capability index and package READMEs, and `development/jini-queued.json`. If Jini has it, use that entry point, even when an app copy already exists; the app copies listed in `jini-queued.json` are being replaced, so don't extend or build on them. If Jini lacks it, don't build it here: put `JINI GAP: <one-line spec>` in the PR body and stop on that item. Never add your own entry to `development/app-local-allowlist.json`; only the owner approves one (PR label `app-local-approved`). Every PR body has a `Jini check: <entry used, JINI GAP sent, or n/a>` line. `scripts/check-jini-first-diff.mjs` (in gates and check:quick) fails on growth in queued modules and on generic signals unless a commit has a `Jini-check: <@jini-ai entry or JINI GAP: spec>` trailer.
- Before planning any reusable capability, or adding to an app-local module (`development/app-local-allowlist.json`), run `pnpm exec jini-first search "<words>"` and use the Jini import. If Jini lacks it, report the gap (the `JINI GAP:` line above) instead of writing it.
- After every Jini version bump, re-check each `missing in Jini` and `switch pending` entry in `development/app-local-allowlist.json`.
- Before every push, run `pnpm run check:quick` (Oxlint + tsrs on changed files, about 300 MB, a few seconds). Never run full lint, typecheck or gates on the owner's Mac; CI runs them.
- 5 Whys (owner rule, 2026-12-08): before fixing any AI test failure, repeat bug, or bug seen in more than one app, keep asking "why?" until you reach a structural cause, backing each why with evidence (log, tool call, file:line). "The model made a mistake" is never the root. Name the layer: app, Jini or template. Fix Jini or shared causes once, there.
- Put the 5 Whys and its `Root + Layer` in each bug filed in the private lessons tracker, and one `Root: …` line in the fix commit message. The full rule is in the shared AI app template §12b.
- IRON RULE: anything a user can do, or might struggle with, the in-app AI must be able to figure out and do for them. Every user-facing control needs a registry command for the same outcome, plus the read/context tools the AI needs to use it (positions, IDs, current page or selection). "Chatless" is only for truly human-only acts (signing itself, typing passwords, OS permission grants). Hand-checks must ask the AI to do each new control's job through chat.
- Never use the OS keychain or Electron safeStorage.
- Never commit secrets, personal data or build output.
- Never commit a real SQLite database: the owner's or any user's data (`*.sqlite`, `*.db`, their `-wal`/`-shm`/`-journal` files). Only a blank database may ship, schema only with no user rows, named `*.blank.sqlite` or `*.blank.db`. `.gitignore` blocks every other name, and CI must fail on any other tracked file starting with "SQLite format 3" or on a blank database that holds user rows.
- Never use OpenCode. Engines are Claude Code, Codex and agy only.
- Vendor or use-case code lives only in `plugins/agent/<name>`, never in core. New actions are typed commands in the command registry with parity entries in `development/parity/route-tool-parity.json`.
- Keep every `@jini-ai/*` package at the same published version.
- Agents may read the owner's app data (`~/Library/Application Support/Do It For Me`: chats, logs, databases) to debug what the owner saw, preferably from a copy. Automated tests, evals and hand-checks still use their own throwaway data folder and a port other than 5176, so they never overwrite the owner's data or collide with the owner's running app.
- Never edit Jini (`@jini-ai/*`). Report needed Jini changes in `development/` instead.
- Write a short report of what you ran and the results in `development/`.

## Talking to the owner: attention only, no play-by-play (standing rule, owner 2026-12-11)
Message the owner only when one of these is true:
- **It needs their action:** an approval, a sign-in, a permission prompt, or a merge or publish they must OK.
- **It needs their decision or opinion:** a choice that is theirs to make (scope, product behavior, pricing, licence).
- **Something is on fire:** main or a release is broken, data is at risk, there is a security problem, or work is blocked with no way forward.

Otherwise stay quiet: no per-commit, per-CI-run or per-heartbeat updates, no "still running", and no relaying of routine peer reports. The inflight ledger, commit messages and handoff files in `development/` are the record. When something does need the owner, lead with what you need from them, in a line or two. Reports between agents are still fine.
