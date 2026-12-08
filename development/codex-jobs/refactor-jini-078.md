# Upgrade Jini 0.7.6 → 0.7.8 (owner OK, 2026-12-07)

Rules: AGENTS.md plus `development/codex-jobs/wave2-cloud-overrides.md` (gates, ratchets down only, no test suites, push rules). Never edit Jini.

1. Bump every `@jini-ai/*` dependency in every workspace to exactly `0.7.8` (all 22 stay on one version), then update the lockfile with the repo's pinned pnpm.
2. Known 0.7.8 install issues (Tovu; fixed in 0.7.9):
   - `@jini-ai/ui` conflicts with `@excalidraw/excalidraw` 0.18.1's Radix version (ERESOLVE). DIFM uses Excalidraw (apps/desktop). Fix with the narrowest pnpm override that resolves it, and add a comment saying it can go when Jini 0.7.9 lands. Check that Excalidraw still opens and draws (loopback browser-host check).
   - http-kit needs `express`; integrations `./saved-requests` needs `@cfworker/json-schema`; admin's email-editor CSS is missing from dist. DIFM doesn't import these directly. Add a dependency only if the build or runtime actually fails without it.
3. Host note: the MCP run/agent tools (`start_run`, `get_run`, `cancel_run`, `list_agents`, component discovery) are now gated behind the `runManagement` and `agentList` options. The daemon turns them on by default. If DIFM builds its own tool set anywhere, pass both options so these tools stay. Check parity: the tool count must not drop.
4. Fix any type or API breaks from the bump in DIFM code. Note each one in the report.
5. Both gates with `DIFM_GUARD_BASE=bc7baabc`. Write `development/refactor-jini-078-report-2026-12-07.md` (version bump, overrides, breaks fixed, gate results, owner Mac checks). Push per the overrides.
6. Report any Jini bug you hit in the report under "For tovu-04". Don't work around Jini bugs by copying Jini code into DIFM.
