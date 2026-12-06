# R2 — Administration, workspace and records

- Depends on Waves 0–1. Own the Admin feature. The coordinator owns the final Settings and shell slot wiring.
- Own `main/{trash,records,backups}`, `{command-activity,run-activity,tool-activity,tool-row-summary,dashboard,dashboard-day,saved-charts,workspace-setup}.ts` under main and mapped renderer pages.
- Integrate the existing activity-undo port. Keep app-data IPC and shared settings data in composition/shared as mapped, not in a feature reaching across all peers.
- Inject Notification/Messaging/Action Modes/Voice/Calendar views/data into Settings/Dashboard. Do not move their implementations into Admin.
- Keep trash/provider bindings for Chat, Library, Files and Views in composition. Preserve restore/purge rules and day/calendar/notification routes.
- Keep backup/restore formats, encryption and legacy key filenames stable. Vault migrations are a separate serialized follow-up.
- Add injected admin hooks and honest record/backup doubles. Do not migrate SQL helpers or storage while moving packages.
- Preserve activity actor/undo metadata, retention, setup workflow, saved chart IDs and AI context/read entries.
- Done when Settings, Dashboard, Activity, Workspace setup and Trash controls have unchanged commands and visible state.
- Mac verification is contract/backup/slot diff review plus only `node --check` where applicable. Cloud/owner verify disposable backup/restore, undo and Trash flows.
- Record shared wiring requests and follow-up storage risks in the job report. Do not push.
