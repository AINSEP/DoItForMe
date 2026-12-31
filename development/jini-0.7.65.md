# Jini 0.7.65

All `@jini-ai/*` pins and lockfile entries use the public 0.7.65 release. The chat hang fix from `claude/hang-412` (`bc7e466a`) is included.

## What changed in the app

- `features/views-design` lists `linkedom`, `sanitize-html`, `turndown` and `jszip`, which `@jini-ai/office/docs` now expects from the app (`marked` was already listed).
- Jini now registers `appearance.remove`. The app keeps its own command (delete card and revision check) and skips Jini's, because registering both stopped the host from starting. Switching to Jini's tool is a follow-up.
- Jini moved the subagents switch from Agent permissions to Agent behavior, labelled "Use multiple agents". The app catalog has no translation for that label or its tooltip.
- Built HTML is served precompressed again through `openCompressed`, still `no-store`. The gzip test passes.
- `table_operation` with `cancel` or `remove_permission` runs without a delete card; `delete` still asks.

## Run on Linux (Node 24.24.0, pnpm 10.33.2)

Workflow guard, React hook guard, workspace build, gates, guard fixtures, tool coverage (572 of 572 executable tools, 0 failures), unpacked package, asar check and packaged boot passed. The full test run had one failure, the settings switch move above; its test passes after the update. Playwright's download is blocked here, so tests used the installed Chromium (revision 1243 in place of 1255). Coverage floors were not run here.
