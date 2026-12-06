# R2 — Administration, workspace and records

- Depends on R1c and the Library–Media package pilot. Prepare independently, then integrate after Settings, activity and Trash/backup seams. The coordinator owns the final shell slots.
- Create `features/admin` (`@difm/admin`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports.
- Own `main/{trash,records,backups,command-activity.ts,run-activity.ts,tool-activity.ts,tool-row-summary.ts,dashboard.ts,dashboard-day.ts,saved-charts.ts,workspace-setup.ts}` and mapped Admin UI. Keep app-data transport and shared settings assembly in the app.
- Bind typed Zod procedures in app `main/composition/slices/admin.ts` for IPC and HTTP. Receive typed Settings, health and dashboard contributions from composition, including Notification, Messaging, Action Modes, Voice and Calendar. Do not implement sibling features in Admin.
- Use app `bridges/` for Trash providers (Chat, Library, Files, Views), undo and records queries. Preserve restore/purge behavior, retention, activity actor/undo, charts, setup and routes.
- Keep backup/restore formats, encryption and legacy key filenames stable. Serialize any Vault migration with Admin later and do not migrate SQL/storage here.
- Move owned command/read/context coverage. Inject hooks as props, never a hooks Provider. Export honest record/backup doubles and `run<Port>ContractTests(factory)` in `./testing` for memory and SQLite where persisted. Keep frozen paths unchanged.
- Done when both hosts preserve Settings, Dashboard, Activity, Setup and Trash controls and their AI equivalents. Record shared wiring requests and non-growing baseline transfers.
- Mac: only `node --check` on applicable touched files. Report Cloud/owner disposable restore, undo and Trash scenarios and storage risks in `development/`. Do not push.
- **One registry (Tovu review, playbook §3b):** a feature's "procedures" ARE its `./tools` command catalog, zod-checked. Do not build a second procedure registry. The app's one dispatcher mounts that catalog on IPC, browser HTTP and MCP, so the UI and the AI share the same actions. Only non-command channels (streams, events) are mounted as narrow transport ports.
