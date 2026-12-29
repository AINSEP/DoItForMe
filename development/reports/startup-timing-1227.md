# Desktop startup timing, 2026-12-27

**These are Linux timings, not Mac timings.** They come from a 4-vCPU, 15 GB cloud VM running an unpackaged build under Xvfb. A Mac has a different CPU, file system (APFS), security scanning and code signing, and a packaged app loads from `app.asar`. Use the proportions as leads and re-measure on a Mac before deciding on size of gain.

## Answer

The window and chat wait on `packages.ready` for **about 2.7 s on a first run (42% of time to window) and about 0.85 s on later runs (19%)**. It is not the largest cost on later runs: loading the main process's own module graph takes about 1.9 s on every run.

| | First run (8) | Later runs (12) |
|---|---|---|
| Window shown | 6.36 s (6.21–6.69) | 4.41 s (4.25–4.61) |
| Chat usable | 6.98 s (6.83–7.36) | 5.05 s (4.86–5.23) |
| Wait on `packages.ready` | 2.68 s (2.59–2.86) | 0.85 s (0.79–0.95) |
| Wait as share of time to window | 42% (41–43) | 19% (19–21) |
| Wait as share of time to chat usable | 38% (37–40) | 17% (16–18) |
| Whole catalog job (runs partly alongside other setup) | 2.84 s (2.74–3.02) | 0.94 s (0.88–1.05) |

Medians, with ranges in brackets. Times are from process spawn.

- **First run:** a new, empty user data folder each time.
- **Later run:** the same folder again.
- **Chat usable:** the message box is visible and enabled, and the chat host has resolved. On a fresh profile the setup dialog covers the box, and the time does not include closing it. No engine was signed in and no message was sent.

With the guest's page cache dropped before launch (5 runs each), window shown was 7.58 s (7.28–8.19) first and 5.55 s (5.25–5.78) later, and the wait was 2.88 s and 0.91 s. The host's cache could not be cleared.

## Stages

Median time spent in each stage, in ms.

| Stage | First | Later |
|---|---|---|
| Spawn to main module running (Electron boot and loading imports) | 2023 | 2037 |
| Evaluating the imported modules | 431 | 433 |
| App ready, profile and diagnostics | 76 | 94 |
| Services setup before the package wait | 249 | 134 |
| **Waiting on `packages.ready`** | **2682** | **848** |
| Rest of services setup | 400 | 310 |
| To window shown (chat host setup runs here too) | 496 | 517 |
| Window shown to message box enabled | 630 | 628 |

Each row is the median of that stage, so rows do not add up exactly to the totals. A bare Electron app on the same machine reached JavaScript in 67–80 ms and showed a window in 189–249 ms (6 runs). A timing loader put in front of the app's entry started at about 65 ms, so most of the first row is loading this app's imports.

## Which packages take longest

51 bundled packages, 10.6 MB and 666 files. These are one-at-a-time runs (3 first, 3 later) so that each figure is the package's own cost. Figures are ms: pack + preview + seed.

| Package | First run | Files | kB | | Package | Later run |
|---|---|---|---|---|---|---|
| software-engineering | 257 | 167 | 1108 | | software-engineering | 139 |
| google-workspace | 128 | 76 | 478 | | google-workspace | 60 |
| difm-calendar | 104 | 22 | 1411 | | meetings | 48 |
| difm-playbook | 103 | 36 | 54 | | email | 45 |
| ui-ux-design | 101 | 44 | 146 | | action-items | 39 |
| email | 92 | 10 | 3563 | | calendly | 31 |
| shadcn-ui | 69 | 15 | 99 | | ui-ux-design | 31 |
| slide-design | 64 | 9 | 38 | | difm-playbook | 29 |
| discord | 63 | 10 | 28 | | difm-calendar | 27 |
| github | 63 | 15 | 164 | | github | 23 |

No single package dominates. Summed over all 51, in ms:

| Step | First | Later |
|---|---|---|
| Pack (read and hash the source folder) | 199 | 231 |
| Preview (extract to a staging folder, index, delete) | 508 | 607 |
| Install (extract again and publish) | 2049 | 0 |
| Parse, currency check, registry publish | about 100 | about 80 |

The normal app runs four packages at a time, but that is only 7–10% faster than one at a time (2.84 s against 3.04 s first, 0.94 s against 1.04 s later). The work is close to serial.

## Why

1. **Every launch previews every package, even when nothing changed.** `prepare` in `bundled-catalog.ts` calls Jini's `installAgentPlugin` with `previewOnly: true`, which extracts all files to disk and then removes them. It is used to learn the package ID and version before comparing the hash with the installed one.
2. **First-run installs get slower as more packages are installed.** Jini's `publishUnderIdentityLock` calls `readInstalledIdentities`, which reads every installed package, on each install. In one-at-a-time runs the median install rose from 20 ms (first ten packages) to 51 ms (the 41st to 50th) while preview stayed flat, about 0.8 ms more per position. Jini's own seed pass (`withSeedInstall`) reads the identities once. From the slope, the growth is about 1 s of a first run (an estimate, not a measured fix).
3. **File count matters more than bytes.** `software-engineering` (167 files) costs more than `email` (3.6 MB in 10 files).

Layer: DIFM for (1), Jini for (2). `install.js` is identical in Jini 0.7.60 and 0.7.61.

## What I would change

The barrier stays in all of these. "Measured" means tried as a temporary edit to built output and timed. None is committed.

| Change | Effect on later runs | Effect on first run | Status |
|---|---|---|---|
| Skip the preview when the packed hash matches an installed record | Catalog 942 → 465 ms; wait 848 → 374 ms; chat usable about 0.44 s sooner | None expected | Measured, 8 runs |
| Start the chat host after the window shows | Window about 0.54 s and chat usable about 0.45 s sooner | No clear gain | Measured, 6 first and 8 later |
| Turn on Node's compile cache from a small entry file | Module loading about 0.35 s shorter; chat usable about 0.45 s sooner | Not measured | Measured, 8 runs |
| Read installed identities once per seed pass | None (no installs) | About 1 s | Estimated; needs Jini |

The savings were measured one at a time and may not add up.

- **Preview skip:** the ID, version and name must come from the installed record. A new Jini with stricter manifest checks would no longer re-check unchanged bytes. Keep the preview for any hash that is not already installed.
- **Deferred chat host:** `chat-ipc` already waits on the chat host's promise, so an early message waits. Phone, channel and scheduled runs also use that promise and would start slightly later. A hidden start never shows a window, so it needs its own trigger.
- **Compile cache:** not tried in a packaged build. The first launch after an update pays for filling the cache (29 MB here).
- **Jini:** `JINI GAP: a batched install for bundled agent packages that reads installed identities once, and a way to get a package's ID and version without extracting it.`

Not measured, but worth trying: split or bundle the main-process imports (the largest stage), and show a static loading window from a small entry file. A loading window does not make chat usable sooner. Schemes must still be registered before Electron's ready event.

## Opening the window before the catalog is complete

I removed only the `await packages.ready` in `composition/workspace.ts` from the built output (5 first and 5 later runs, on the earlier commit).

| Median | First: with wait | First: without | Later: with wait | Later: without |
|---|---|---|---|---|
| Window shown | 6.36 s | 3.30 s | 4.41 s | 3.07 s |
| Message box enabled | 6.98 s | 3.97 s | 5.05 s | 3.81 s |
| Chat host resolved (a sent message can proceed) | 6.33 s | 6.78 s | 4.37 s | 4.58 s |
| Chat actually usable | 6.98 s | 6.78 s | 5.05 s | 4.58 s |

The window appears much sooner, but chat can answer only 0.2 s (first) to 0.5 s (later) sooner, because the chat host waits on `packages.ready` itself and the catalog competes for the main thread.

What breaks:

- **Computer use is silently missing on a first run (measured).** `wireComputerUse` found 0 bundled packages and returned its empty stub. The command registry had 649 commands instead of 669, all 20 computer commands were gone for that session, and nothing was logged. A later run on an existing profile had all 669.
- **After an app update (from the code, not run):** computer use would read the old record. `enabled()` compares the current digest with the one captured at wiring, so reseeding a changed package would turn it off until restart.
- **Schedule service (from the code, not run):** `upgradeDesktopSchedules` walks `packages.list()` once while the service is built. If that happens before seeding ends, upgrades declared by new packages are missed and the scheduler is armed with old inputs. A fresh profile has no schedules, so this experiment could not show it.
- **Partial tool list:** this is the measured 649 against 669. Waiting inside the chat host is not enough, because commands registered from the installed list during workspace setup are never added later.

This matches section 8 of `backlog-1226-data.md`. A safe version needs computer use and the schedule service to register against the finished catalog, with their IPC handlers present from the start. I would do the cheaper changes above first: the preview skip alone removes over half of the later-run wait with no change to ordering.

## Method

- Commit `23cd8bb8` (Jini 0.7.60), Electron 45.8.2, `pnpm --filter difm-desktop run build`. All tables use this commit.
- `main` moved to `9a438832` (Jini 0.7.61) during the work, so the baseline was repeated there: first run (6) window 6.38 s, chat usable 7.00 s, wait 2.72 s; later (8) window 4.55 s, chat usable 5.17 s, wait 0.89 s. The deferred chat host figures are from this commit.
- Temporary timestamps were added to the gitignored built output only. No tracked source file changed.
- A driver spawned Electron with `--no-sandbox` under `xvfb-run`, with a temporary user data folder and home folder. Xvfb startup is not in the times. The network was restricted.
- No test suites or journeys were run.
