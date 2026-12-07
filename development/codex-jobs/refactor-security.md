# R0a — Security and port footguns

- Depends on owner approval of the reviewed plan. Land before R0b takes its baseline.
- Own `apps/desktop/src/main/skills/access.ts` and its registration in `main/local-services.ts`.
- Require the selected skill's declared executable to be present and allowed before approval and again at use.
- Inject the actual profile root. Apply one path policy to reads, directory listings and writes.
- Deny userData, vault keys and DB/sidecars. Account for canonical parent paths, new targets, symlinks and platform path behavior.
- Reuse `contracts/external-link.ts` for the shared opener and align `main/{desktop-mcp-wiring,index,window,local-services}.ts` and applicable web shell/Views paths.
- Keep native notification settings as a separate fixed OS action. Do not accept non-web URLs from callers.
- Own `apps/desktop/scripts/{dev-port,launch-dev}.ts`, `src/web-host/index.ts` and `apps/desktop/README.md` for the explicit browser port contract.
- Require valid browser port configuration before probing or binding. Do not probe or bind 5176 during work.
- Confirm no dynamic import/registration before deleting `main/plugins/toggle-tool.ts` and `renderer/pages/sheets/SheetEditor.tsx`.
- Remove only the corresponding renderer-effects baseline entry. Keep skill IDs, approvals and allowed ordinary file/link behavior.
- Done when both entry paths follow the same port policy and security denials are typed/plain and do not expose private paths.
- Mac verification is source review and only `node --check` where applicable. No tests, browsers or gates here.
- Handoff for approved Cloud/owner verification lists denied/protected cases and allowed cases on disposable data. Write the job report. Do not push.
