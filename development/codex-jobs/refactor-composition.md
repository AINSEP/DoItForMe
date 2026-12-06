# R1b — Composition, transport and provider seams

- Depends on R1a and `@difm/contracts`. Own the app's shared composition API. No vertical package extraction yet.
- Split `main/local-services.ts` into `main/composition/index.ts`, a one-line-per-slice `manifest.ts`, `slices/<f>.ts` binders and named pairwise `bridges/`. Define the shared descriptor and stage renderer shell/Settings/Dashboard slots.
- Both host entry points use the same start/stop API. Preserve readiness, subscriptions, migrations, cleanup, rollback and profile lease behavior.
- Move Chat and PDF first to transport-agnostic, typed Zod procedures bound to ports. The app mounts the same procedures through checked `handleIpc` and HTTP adapters, preserving both real and synthetic senders, redaction and registry-owned validation.
- Inventory concrete channels including loops and shared handlers, response/error/stream envelopes, event cleanup and specialized sender exceptions. Leave sandboxed preload CJS, globals and literal channels unchanged. Add static contract coverage to an allowed Cloud gate.
- Use the existing `plugins/agent/google-calendar` through a neutral provider port and app binder. Own Calendar wiring, credential seams and affected nav/Dashboard copy. Preserve provider IDs, OAuth grants, proposal/write approval and translations.
- Stage Tasks–Chat, Library–Documents, Office–Documents, Views–Documents, Vault–Extensions and Admin Trash/Settings bridges. Define neutral contribution interfaces in contracts and inject Settings, health, extension and command contributions through composition.
- Done when both hosts consume public inputs and Wave 2 has owned binder paths, transport mappings, contribution slots and integration handoffs. Maintain the freeze, parity and UI behavior.
- Mac: only `node --check` on applicable touched files. Report the remaining IPC worklist and Cloud/owner scenarios in `development/`. Do not push.
- **One registry (Tovu review, playbook §3b):** a feature's "procedures" ARE its `./tools` command catalog, zod-checked. Do not build a second procedure registry. The app's one dispatcher mounts that catalog on IPC, browser HTTP and MCP, so the UI and the AI share the same actions. Only non-command channels (streams, events) are mounted as narrow transport ports.
