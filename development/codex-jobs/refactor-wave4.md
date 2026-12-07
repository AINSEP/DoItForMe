# Wave 4 (after the Jini 0.7.8 upgrade lands; owner OK, 2026-12-07)

From `development/refactor-master-plan-2026-12-06.md`, Wave 4. Four parallel jobs, each starting from `origin/codex/refactor` after `refactor-jini-078` has pushed.

Rules: AGENTS.md plus `development/codex-jobs/wave2-cloud-overrides.md`. Never edit Jini; use only what 0.7.8 publishes. If something is missing, write it under "For tovu-04" in your report and keep DIFM's current code. Not yet public: file-processor, theming, theme-*, voice. `@jini-ai/canvas` IS published at 0.7.8 (tovu-04 confirmed, 2026-12-07). Iron rule: every user-facing control keeps its registry command and parity entry, and the parity count never drops without a matching deletion that the report explains.

## W4a `wave4-delete`: delete rather than rebuild
- mcp-oauth → `@jini-ai/oauth` plus Jini's MCP client.
- scheduler → daemon routines.
- outbox → Jini's fenced outbox.
- Evaluate Jini durable-runs for chat-runs. Adopt it only if it's a clean swap; otherwise write the evaluation in the report.
- Existing user data (scheduled items, pending outbox rows, OAuth tokens) must keep working. Migrate on fixture copies; never touch real userData; never use the keychain or safeStorage.

## W4b `wave4-readers`: file-reader and capture
- Use Jini's file-reader for PDF, docx and xlsx reading. If it lives in the unpublished file-processor package, skip it and say so.
- Wire Jini's capture adapter into the `captureScreenshot` port.

## W4c `wave4-nav`: Jini navigation and page tools
- Adopt Jini's navigation and page tools, and delete DIFM's copies. The AI must still be able to open every page and panel, read the current page and selection, and click every control.

## W4d `wave4-shell`: host migration and the App.tsx split
- Tovu's "Host migration" list: canvas imports from `@jini-ai/canvas` 0.7.8 (including the ./sketch-editor and ./renderers annotation moves noted in `development/refactor-jini-078-report-2026-12-07.md`) and ScreenFrame → DevicePreviewFrame.
- Split the App.tsx shell into small composed parts with no behavior change.

Each job: stay in its own area, keep shared-file edits append-only, ratchet down only, run both gates, write `development/refactor-<job>-report-2026-12-07.md` with the exact owner chat prompts (main chat and side panel), then push per the overrides.
