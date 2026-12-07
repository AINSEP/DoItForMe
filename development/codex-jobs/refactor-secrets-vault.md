# R2 — Secrets, API keys and website logins

- Depends on R1c and the Library–Media package pilot. Confirm Vault seams before Extensions and Messaging integrate, and coordinate backup compatibility with Admin.
- Create `features/secrets-vault` (`@difm/secrets-vault`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports.
- Own `main/{secrets*,desktop-vault*,secret-*.ts,api-key*.ts,fast-api-keys.ts,login-approvals.ts,login-commands.ts,login-csv.ts,website-logins.ts}` and `renderer/pages/{Secrets.tsx,secrets-i18n.ts,secrets.css,passwords}`.
- Bind typed Zod procedures in app `main/composition/slices/secrets-vault.ts` for IPC and HTTP. Expose caller-scoped reference/status or credential-use ports to Extensions, Messaging, Chat and backups only through app `bridges/`. Do not move fast-API execution or OAuth policy here.
- Preserve the three key identities, environments, encrypted schemas, scopes, file paths and backup compatibility. No keychain, safeStorage, real profile reads or keyring migration in this move. Serialize consolidation later with Admin restore and rollback.
- Preserve login grants, redaction, approval, secret-once behavior and existing parity exemptions. Keep values out of logs, props, reports, tools and Admin contributions.
- Move owned command/context coverage and hooks as props, never a hooks Provider. Export fixture-only caller/status doubles and `run<Port>ContractTests(factory)` from `./testing` for memory and SQLite where persisted. Keep frozen paths unchanged.
- Done when credentials, status UI/chat and restore format are unchanged on both hosts. Document backup handoffs and non-growing baseline transfers.
- Mac: only `node --check` on applicable touched files. Report Cloud/owner scenarios for empty and legacy-shaped disposable profiles in `development/`. Do not push.
- **One registry (Tovu review, playbook §3b):** a feature's "procedures" ARE its `./tools` command catalog, zod-checked. Do not build a second procedure registry. The app's one dispatcher mounts that catalog on IPC, browser HTTP and MCP, so the UI and the AI share the same actions. Only non-command channels (streams, events) are mounted as narrow transport ports.
