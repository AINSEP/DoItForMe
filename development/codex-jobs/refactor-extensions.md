# R2 — Extensions, plugins, skills and external MCP

- Depends on Waves 0–1 and the Vault capability boundary. Coordinate with Views, Chat and Admin before switching the shared composition bindings.
- Own `main/{plugins,skills,browser-tab,computer-use,ainsep,action-modes}`, `external-mcp*.ts`, `desktop-mcp-wiring.ts`, `mcp-ui-sandbox.ts`, `fast-api-executor.ts` and `web-tools.ts`.
- Own mapped plugin/package/skill/integration/action-mode renderer files. Preserve right-rail and Settings adapters through composition.
- Keep vendor implementation/manifests in `plugins/agent/<id>` and existing plugin catalog/resources. Avoid hard-coding new vendor IDs in core.
- Keep MCP/OAuth grants, caller and redaction, skill access policy, process isolation, WSS/stdio framing and approval semantics unchanged.
- Do not migrate `packages/mcp-oauth` now. Keep native host, browser companion, shared transports and runtime-loaded paths compatible.
- Use ports for Chat availability, secret references and Views contributions, including optional missing capability behavior.
- Move owned command contributors and injectable views. Document any allowed loader edge and why it cannot be static.
- Done when extension/chat surfaces see the same enabled tool IDs, compatibility/setup state, consent and context on both hosts.
- Mac verification is read-only resource/manifest/source review plus only `node --check` where applicable. Cloud and owner validate staged plugin/companion discovery and allowed workflows.
- Write the job report and list owner-only checks without trying real accounts. Do not push.
