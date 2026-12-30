Run the owner-requested DIFM AI stress batch in the DoItForMe Codex Cloud environment.
Use synthetic data, the owner’s Codex Cloud model session, and Jini’s published external-driver protocol.
Use no real credentials. Make no edits to app code.

From the repo root, start DIFM headless and drive the 16 multi-turn, cross-tool workflows while this command runs:

```sh
JINI_EXTERNAL_DRIVER=1 corepack pnpm run evals --skip-build --stress --page workflows --batch-size 20
```

Keep one batch session and let the runner execute and verify its per-case reset.
Use DIFM’s normal tools and approval cards. Record the actual outcome, batch
position, session and reset result for each case in `development/cloud-run-<date>.md`.
If setup, runtime or execution prevents the run, write `not runnable: <reason>`
and report any completed cases. Open a PR containing only that Markdown report.
