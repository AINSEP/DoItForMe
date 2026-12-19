# DIFM to-dos: dev watcher and plugin cleanup (Codex Cloud)
Read `development/codex-jobs/cloud-1218/_rules.md` first.
1. **Dev watcher**:
   - browser-mode HMR: `web-host/vite-renderer.ts` has `hmr: false`; turn it on safely;
   - main-process auto-restart on source change for `pnpm run desktop` dev.
   - Stopping the parent must stop every child process. Today an orphaned `pnpm run build:main` group keeps running after Ctrl+C, so use one process group and forward SIGINT/SIGTERM.
2. **Plugins**:
   - re-apply per-user overlays after a plugin update;
   - a working uninstall: remove files and registrations, keep user data unless asked;
   - make sure the AI can do both through commands (iron rule: anything a user can do, the AI can do).
