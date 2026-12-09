# 1C · M7 stub sweep, branch codex/rf-m7-stubs

Start from `codex/rf-m7-stubs`, cut from `codex/refactor` at `ca344e32` (integration 5: M1–M6 merged, CI with full tests, 424/424 tool coverage).

Do row M7 of `development/refactor-finish-plan-2026-12-07.md` §2 ("1C · stub sweep"). Delete every compatibility stub in Appendix A whose Owner is `M7` (192 rows, under "compat stub (delete when callers move)"). Rewrite each caller to import the real owner: the public package entry or a host port. Only caller/import rewrites and deletions are allowed, with no behavior changes.

- Before deleting a stub, prove it has zero callers. Use the AST resolver, plus a search for lazy, modeled and string references such as dynamic `import()`, loader tables, parity JSON, build and Vite config, eval fixtures and plugin manifests. Check again after the builds.
- No new package cycles. Any cycle-host adapters that remain must contain host wiring only.
- Keep the frozen and pinned host façades the plan names: the 13 frozen canvas files, the two forwarding leaves ViewCanvas uses, and `ScreenFrame`, `screen-document`, `ShellChrome`, `DeckEmbed`, `ChatCharts`/`ChatDataView`, the frozen-adjacent Views adapters, and the lazy `EmbeddedEditor.tsx` façade. Verify the 13 frozen files are byte-identical.
- Work in serial batches, by area (main, renderer, app features, plugins and tooling). After each batch, run gates, guards:fixtures and `pnpm test`, and commit.
- If a stub can't be removed without a behavior change, leave it and record why in the report.

## End state
- `pnpm test` passes in full (59/59 or more).
- `xvfb-run -a pnpm run tool-coverage` shows 0 grandfathered and 0 failures.
- `pnpm run gates` and `pnpm run guards:fixtures` pass. The general, R1d and storage guard counts are equal or lower.
- The parity count is unchanged unless a deleted stub was itself a parity key. Explain any such case.

Write the report to `development/refactor-m7-report-2026-12-08.md`. Include:
- a batch table: commit, stubs deleted, callers rewritten, gates, tests, and guard counts;
- each stub kept, with its reason;
- the before and after file count for the `apps/desktop/src/features` and `main` stubs.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=ca344e32 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/rf-m7-stubs. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
