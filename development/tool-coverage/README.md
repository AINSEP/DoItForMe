# Tool behavior coverage

With Node 24+, the pinned pnpm, and Chromium available:

```sh
DIFM_GUARD_BASE=<trusted-integration-base> pnpm run tool-coverage
```

The command builds the web host, starts a fresh loopback profile and uses a synthetic Claude CLI to read the real MCP `tools/list` and the full scoped registries. The default bundled plugin set is loaded. A local metadata-only companion exposes one synthetic browser capability. Enumeration cannot use the tool call path and does not load any owner profile, credentials or vendor. The fixture uses Playwright's headless Chromium by default. If it is not present, it can use installed Chromium or a path supplied via `DIFM_COVERAGE_CHROMIUM`.

A second isolated profile runs the behavior tests through the same agent MCP path. Artifacts in `.difm-integration/tool-coverage/` are replaced for each invocation:

- `tool-catalog.json` contains canonical names and fixture availability. It includes commands accessed through `invoke`, `get` or `find`, scoped delegated tools, and names published directly by MCP.
- `covered-tools.json` contains only the IDs whose registered behavior tests completed all their assertions.
- `tool-coverage.json` reconciles the catalog, behavior and eval evidence, exception debt, and demo capability gaps.

Eval evidence comes from the latest graded report for each case and engine in `development/evals` (or `DIFM_TOOL_COVERAGE_EVAL_DIR`). The authored pairs in `eval-evidence.mjs` require a passing exact-command check and a passing behavior or receipt check. Failed, flaky, owner-required, and discovery-only runs supply no coverage. This job does not execute evals. Demo capability claims are a separate availability inventory, useful even without evidence. They do not establish vendor readiness, human approvals, or UI parity.

When adding a tool, include a behavior assertion for the concrete returned data, state change or receipt. Use `coverageTests` in a test that calls the live tool. Do not add bootstrap exceptions. Remove an exception with the change that covers or removes the tool. `pnpm run gates` checks only the static shrink rule against the trusted base, while the full coverage command also catches newly covered and stale exceptions. The first committed exception set is the bootstrap comparison only when the trusted base predates tool coverage. [CI](../ci.md) runs both checks and uploads the report and any screenshots captured from a failing fixture.
