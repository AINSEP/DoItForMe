# Wave 1B part 3 integration · 2026-12-08

Integrated [the part 3 brief](codex-jobs/rf-integrate-1b3-1208.md) on `codex/refactor`. The checked remote tip matched the requested `e480c10e6cf8fc4903a0c275b5eb2db0efee37b4`. Its parent is the brief’s integration base `7a5db12d`, and its only additions were two briefs. The merges were based on the remote tip to preserve those briefs and keep the push a fast-forward. All delivery merges used `git merge --no-ff`.

| Step | Source tip | Merge | Gates | Guard fixtures | General / R1d / storage |
| --- | --- | --- | --- | --- | --- |
| Trusted guard base | `985687ba` | — | — | — | 587 / 329 / 114 |
| Start | `e480c10e` | — | — | — | 291 / 251 / 108 |
| Calendar timing and reload | `100cee7b` | `1d6e17da` | Passed | Passed | 291 / 251 / 108 |
| Audio IPC and Meetings shutdown | `2cf56894` | `8eb73cfb` | Passed | Passed | 291 / 251 / 108 |
| Renderer UI guards | `3336e577` | `03ac7497` | Passed | Passed | 268 / 251 / 108 |
| Every-tool coverage | `a64f60a4` | Skipped | — | — | — |

At startup, `origin/codex/rf-tool-coverage` did not contain `development/tool-coverage-report-2026-12-08.md`, so it was not merged.

## Conflict resolutions

- **Calendar.** The merge was clean. The workspace clock already lands in the active desktop turn policy after M5. Reload restores the same-route selection in the renderer's shared selection module. The regression goes through the live renderer context capture and `turnPrompt` from the Chat feature. No old prompt implementation was restored.
- **Audio IPC and Meetings.** Kept M5's three compatibility forwarders. Voice Settings and audio reads now recognize typed cancellation in the Chat feature. The host transcription adapter converts typed cancellation back to the capture layer's existing no-result value. The window close/quit path retains M6 composition and flushes recording before teardown.
- **UI guards.** Kept M5's two Chat history forwarders and moved the existing translated close button into a JSX slot in the current Chat feature. The dock owns the dialog role and ID, and the button still closes the same panel and restores focus to its trigger. The merged guard snapshot removed the 23 still-present upstream rows. The twenty-fourth row, for the old dock path, was already gone. Compared row identities in all three ledgers after each merge. No additions, rekeys, raised ceilings, or recaptured baselines.

## Verification

Installed with Node 24.22.3 and pnpm 10.33.2 using `pnpm install --frozen-lockfile`. The lockfile stayed unchanged. After each merge ran both:

```sh
DIFM_GUARD_BASE=985687bacac9a6285a5ba5ff2721e40a619450d1 pnpm run gates
pnpm run guards:fixtures
```

The final guard fixtures confirmed names, visible dialog close controls, friendly MIME labels, theme colors, exclusions, and shrink-only debt. Each passing gate classified 694 routes and IPC actions with zero errors and checked 538 playbook fixture names. The storage guard stayed at 52 store sites and 108 schema entries, with zero raw transactions and statements. The R1d breakdown stayed at 186 catch-use, 13 specific-copy, and 52 reporter-copy findings. Checked all 13 frozen canvas files by comparing working bytes and committed blobs with `6df266481b0312ff1a37fdefc1eada68ef1a415c` after each merge. The parity manifest and all four upstream regression files are unchanged.

Ran the named regressions on the final integrated tree:

```sh
TZ=America/Los_Angeles node --conditions=@difm/source --import tsx --test apps/desktop/src/main/calendar-time.test.ts apps/desktop/src/renderer/assistant-reload.test.ts
TZ=Europe/Berlin node --conditions=@difm/source --import tsx --test apps/desktop/src/main/calendar-time.test.ts apps/desktop/src/renderer/assistant-reload.test.ts
node --conditions=@difm/source --import tsx --disable-warning=ExperimentalWarning --test apps/desktop/src/main/audio.test.ts apps/desktop/src/main/meeting-shutdown.test.ts
```

| Regression run | Tests | Pass | Fail | Cancelled | Skipped |
| --- | ---: | ---: | ---: | ---: | ---: |
| Calendar and reload · America/Los_Angeles | 9 | 9 | 0 | 0 | 0 |
| Calendar and reload · Europe/Berlin | 9 | 9 | 0 | 0 | 0 |
| Audio and Meetings | 9 | 9 | 0 | 0 | 0 |

No demo-script cases, evals, journeys, headed runs, or Mac checks ran. Native close and quit with a physical microphone remain outside this sandbox verification. No Jini changes were needed. The sole push destination is `refs/heads/codex/refactor`.
