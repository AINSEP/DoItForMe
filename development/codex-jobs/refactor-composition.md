# R1b — Composition, transport and provider seams

- Depends on R1a. This job owns the shared main composition registry and the renderer integration seams Wave 2 will consume.
- Split `main/local-services.ts` into `main/composition/index.ts`, explicit bind slots and named pairwise bridges.
- Repoint `main/index.ts` and `web-host/index.ts` through that public input/result. Preserve readiness, subscriptions, migrations, cleanup, rollback and profile lease behavior.
- Separate renderer-shell composition (App/Settings, routes and dictionaries) from domain components via slots or stable entry shims. No shell redesign.
- Own `main/chat-ipc.ts`, `main/pdf/ipc.ts`, the sender/redaction wrapper and browser RPC adapters when needed for compatibility.
- Funnel requests through checked, redacting adapters. Parse once per actual boundary, delegating command-forwarding payload validation to the existing registry.
- Inventory concrete channel names including loop registrations and shared handlers. Preserve error/response/stream envelopes and guarded specialized senders.
- Leave sandboxed `preload/*.cts` unchanged. Add static channel/global coverage to an allowed Cloud gate and track other IPC sites for later conversion.
- Own `features/calendar/{main,renderer,contracts}`, applicable dashboard/nav strings, `main/plugins/credential-tool.ts`, provider composition and `plugins/agent/google-calendar`.
- Use the existing Google Calendar plugin and narrow provider port. Preserve OAuth identifiers, grants, proposal flow, source identifiers and translations.
- Stage port/bridge contracts for Tasks–Chat, Library–Documents, Office–Documents, Views–Documents, Vault–Extensions and Trash/Settings dependencies.
- Done when each Wave 2 job knows its owned bind and integration handoff, and neither host depends on feature-private wiring.
- Mac verification is channel/boot/teardown diff review and only `node --check` where applicable. Cloud and owner verify both hosts and calendar with disposable fixtures. Report. Do not push.
