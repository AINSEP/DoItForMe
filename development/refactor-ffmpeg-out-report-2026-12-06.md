# FFmpeg Transcode retirement

Started at `d5c0ea32` on `codex/refactor`. The retirement is in `acd9c778`.

## Removed and retained

- Removed `ffmpeg-transcode` from `plugins/agent/catalog.json`. No tracked plugin folder or files were present. The former registration pointed at an upstream manifest shipped by `@jini-ai/agent-plugins`. DIFM's Electron Builder file list now excludes that manifest directory and the upstream compiled transcode adapter, while other Jini plugins still ship.
- The existing Extensions registry ignores the retired ID on list and lookup without deleting stored records or files. Catalog discovery skips the ID even when the shared package is installed in development, and package preview refuses reinstalling that ID from an archive. There were no dedicated DIFM commands, route parity entries, translations, or settings controls to remove. The generic plugin commands and UI are unchanged.
- The separate `features/library-media/src/adapters/ffmpeg.ts`, its preview wiring, and local `ffmpeg`/`ffprobe` lookup are unchanged. This removal uses the existing Extensions and Library Media feature template and dispatcher. No new feature, runtime boundary, or command was needed.

## Verification

| Measure | Branch base | Retirement |
| --- | ---: | ---: |
| Exact guard allowance / matching findings | 614 | 614 |
| R1d error findings | 343 | 343 |
| Strict `why/lost-rationale` findings | 8 | 8 |

R1d stayed at 256 ignored-error findings, 73 uncataloged catch-copy findings and 14 specific-copy findings. No ratchet allowance, exemption, guard, or frozen file was changed. There were no drops to prepare.

- With Node 24.22.3 and repo-pinned pnpm 10.33.2, the frozen install passed. After `git pull --rebase origin codex/refactor`, `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed. `DIFM_GUARD_BASE=bc7baabc pnpm run gates` passed parity (683 routes and IPC actions, zero classification errors), transport, turn-one tools, typechecks, production builds, and all ten features' conformance before stopping at the rationale guard. The R1d and 538-name playbook checks also passed separately.
- A clean detached checkout of `d5c0ea32` reproduced all eight strict findings against `bc7baabc`. They are in `apps/desktop/src/contracts/design.ts`, `evals/fixtures/browser-site.mjs`, `evals/lib/companion.mjs`, `evals/run.mjs`, and `plugins/agent/ainsep/companion.mts`. They are outside this job. No push was attempted because Wave 2 requires a passing full gate before pushing.
- The emitted browser host on `localhost:5294` loaded a disposable profile containing a legacy enabled FFmpeg install. Plugin inventory, search and settings loaded normally. The retired plugin did not appear, the enabled row remained on disk, and unrelated settings and plugin state were preserved. Explicit attempts to preview the catalog install or legacy ZIP were refused. Importing a synthetic 1.5-second MP4 returned a decodable 480×360 JPEG poster and byte-identical playback.
- Staged Linux x64 with Electron Builder 26.18.0 and Electron 43.8.13. Verified the staged resources and ASAR did not contain the transcode plugin files and did contain the emitted Library preview adapters and another upstream plugin. The Cloud network refused the Playwright Chromium download. The loopback check exercised the host transport, not the live renderer or a signed-in chat engine. No test suites, evals, or journeys ran.

## Owner check on Mac

Open a disposable profile with the old plugin enabled. Confirm Settings and Agent Plugins load without an error toast and FFmpeg Transcode no longer appears. Import a short MP4 into Library and confirm it shows a video thumbnail and still plays. With that item selected or attached, ask full Chat and the docked assistant exactly **“transcode this video”**. Expect the assistant to say it cannot transcode video here and not offer or invoke a FFmpeg Transcode tool.
