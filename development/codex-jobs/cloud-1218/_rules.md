# Rules for every Codex Cloud job (owner, 12-18)

Expose plugins and tools without caller, agent, child, surface, tier or role filters or allowlists. Features default on. Require approval cards before spending, posting or publishing, sending, and deleting. Obtain consent before tracking or telemetry. Keep owner-route authentication, credential isolation from agent child processes, path-traversal protections, SSRF protections, and redaction. Record other safeguards as OWNER-DECIDE and preserve them until the owner rules.
- You run in Codex Cloud, in the DoItForMe environment. Start from `main`.
- Don't run tests, evals, demo scripts or journeys; CI runs them after the PR. For quick checks, run tsrs (`node_modules/.bin/tsrs -p tsconfig.json --noEmit --noUncheckedSideEffectImports false`) and oxlint (`pnpm exec oxlint -c .oxlintrc.json <dir>`), each scoped to one package. Don't run tsc, eslint, `check:complexity` or builds.
- Keep every function you touch at complexity 10 or less. Keep host injection: features get their UI and ports from the `apps/desktop` composition.
- The repo is public: write no local paths and no personal data. Treat `@jini-ai/*` packages as read-only; if Jini is missing something, write "JINI: <gap>" in the summary.
- Check for staleness first. If an item already landed on `main`, write "STALE: <evidence>" for it and move on.
- Make one commit per item. Record bugs and to-dos in the private lessons tracker (agents on the owner’s machine have its path). Don't add report files to the repo.
- Finish with a summary of one line per item: FIXED <sha> (+/− lines), STALE, or STOPPED <reason>.

## Pull requests (CI waste rules, AGENTS.md)
- Open a **draft** PR and push each unit to it. CI skips drafts. When you're done, run `gh pr ready` so CI runs once on the final head.

Follow the [Cloud browser setup](../_rules.md) before any browser check.
