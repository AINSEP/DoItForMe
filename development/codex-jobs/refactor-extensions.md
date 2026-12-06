# R2 — Extensions, plugins, skills and external MCP

- Depends on R1c, the Library–Media package pilot and Vault capability seams. Agree Chat, Views and Admin bindings before integration.
- Create `features/extensions` (`@difm/extensions`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports.
- Own `main/{plugins,skills,browser-tab,computer-use,ainsep,action-modes,external-mcp*.ts,desktop-mcp-wiring.ts,mcp-ui-sandbox.ts,fast-api-executor.ts,web-tools.ts}` and the mapped plugin/package/skills/integrations/action-mode views. Keep vendor code and manifests in `plugins/agent/<id>`.
- Bind typed Zod procedures in app `main/composition/slices/extensions.ts` for IPC and HTTP. Use app `bridges/` for Chat tool availability, scoped Vault references and Views. Accept typed extension-point/command contributions from composition and hand Settings/health contributions to Admin the same way.
- Preserve MCP/OAuth grants, redaction, skill access policy, process isolation, WSS/stdio, approvals, optional missing-capability behavior and runtime-discovered paths. Retain `packages/mcp-oauth` and keep native host and companion packaging stable.
- Place the real-browser driver behind one static playwright-core adapter. Declare playwright-core where the adapter imports it and ship it in app production dependencies as planned. Keep root dev/eval resolution until those callers are repointed. Coordinate with Documents and the integrator. No browser download or real-account checks.
- Move owned command/context contributions and hooks as props, never a hooks Provider. Export port doubles and `run<Port>ContractTests(factory)` in `./testing` for memory and SQLite where persisted. Document intentional loader edges. Keep frozen paths unchanged.
- Done when both hosts preserve tool IDs, startup/compatibility state, consent and context. Record non-growing baseline transfers and packaging handoffs.
- Mac: only `node --check` on applicable touched files. Report Cloud and owner staged plugin/companion scenarios in `development/`. Do not push.
