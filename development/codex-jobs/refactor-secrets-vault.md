# R2 — Secrets, API keys and website logins

- Depends on Waves 0–1. Coordinate with Extensions, Messaging and Admin before cutover. Do not combine credential relocation with a storage migration.
- Own `main/{secrets*,desktop-vault*,secret-*.ts,api-key*.ts,fast-api-keys.ts,login-approvals.ts,login-commands.ts,login-csv.ts,website-logins.ts}`.
- Own `renderer/pages/{Secrets.tsx,secrets-i18n.ts,secrets.css,passwords}` and credential-specific UI/bridge bindings.
- Expose only typed credential/reference/status APIs to extensions, messaging, chat and backup. Keep fast-api execution and OAuth policy with their own slices.
- Retain the three existing key identities, environments, encrypted schemas, scope names, file paths and backup/restore compatibility for the move.
- Preserve current login grants, redaction, approvals, secret-once behavior and parity exemptions. Never use keychain or safeStorage.
- Plan vault/keyring consolidation as a serial follow-up with Admin backups, rollback and explicit migration review. Do not read real profile material.
- Add caller/credential status doubles using fixture data only. Do not leak secret values into logs, props, reports or tools.
- Done when credential IDs and status UX survive the move on both hosts, and backups can still restore the same format and key scopes.
- Mac verification is source and format review plus only `node --check` where applicable. Cloud/owner check using empty and legacy-shaped disposable profiles.
- Report external handoffs, untouched keys and migration prerequisites. Do not push.
