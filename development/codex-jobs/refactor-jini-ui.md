# R3b refactor-jini-ui (Wave 3)

From `development/refactor-master-plan-2026-12-06.md`, Wave 3, audit step 8: swap DIFM's own versions for Jini Memory, Skills, ExternalMcp, FileDrop, MentionAutocomplete, NotificationsTab, RecurringSchedulePicker, charts (drop recharts) and panel-kit.

Rules: AGENTS.md plus `development/codex-jobs/wave2-cloud-overrides.md`. Never edit Jini. Use only components the pinned `@jini-ai/*` version actually exports: check each one first. Skip any that are missing or don't fit, and write the gap to `development/jini-requests-ui-swaps-2026-12-06.md`. Start from Jini CSS (variables, admin-widgets, ui-kit plus applyAdminTheme), never hand-rolled tokens.

1. One swap per commit. Each swap keeps every user-facing control's registry command and parity entry (the iron rule), plus the i18n strings for icons and tooltips.
2. Delete the DIFM copy each swap replaces, and drop recharts only if nothing else still uses it.
3. Run alongside R3a and the FFmpeg removal: stay in UI component files, append-only edits to shared files.
4. Write `development/refactor-jini-ui-report-2026-12-06.md` with the swaps done or skipped (and why), gate results, and one owner chat check per swap: an exact prompt that makes the AI do that control's job, in the main chat and the side panel.
