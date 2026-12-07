# Remove the FFmpeg Transcode agent plugin (owner, 2026-12-06)

The owner is moving video editing and transcoding to Sanaa Studio. DIFM keeps only the Library video thumbnails.

Rules: AGENTS.md plus `development/codex-jobs/wave2-cloud-overrides.md`.

1. Remove the "FFmpeg Transcode" agent plugin: its `plugins/agent/` folder (or wherever the extensions refactor placed it), its `plugins/agent/catalog.json` entry (`ffmpeg-transcode`), its registry commands, its parity entries in `development/parity/route-tool-parity.json`, its i18n strings, and any settings or UI that exist only for it.
2. Keep the Library video thumbnails working: `packages/library/src/adapters/ffmpeg.ts` (or its refactored location) and whatever it needs stay.
3. If users might have the plugin enabled in saved settings, make loading tolerate the missing plugin id (no crash, no error toast).
4. Gates with `DIFM_GUARD_BASE=bc7baabc`; ratchets only go down.
5. Report: `development/refactor-ffmpeg-out-report-2026-12-06.md`, with the files removed and an owner check ("Library still shows video thumbnails; ask the chat 'transcode this video' and it says it can't do that here").
6. Push per the overrides (pull --rebase, fast-forward, never force).
