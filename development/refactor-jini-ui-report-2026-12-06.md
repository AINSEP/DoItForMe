# R3b Jini UI report

## Swap and scope

- Started at `origin/codex/refactor` `d5c0ea32`. Inspected the pinned Jini 0.7.6 artifacts. No Jini files, dependency manifests, lockfile, frozen canvas files, registry, routes or parity entries changed.
- One UI swap in `2c69af3b`. Replaced the duplicate daily, weekdays and weekly cadence controls in `features/tasks/src/react/schedule/editor.tsx` with Jini's exported `RecurringSchedulePicker`. Added the local `cadence.tsx` adapter and `cadence.css`, using the already-loaded Jini variables and theme. Appended the picker labels and weekday tooltips to `packages/contracts/src/i18n/schedules-i18n.ts`. No files moved.
- Kept the native hourly editor (its timezone is not representable in Jini's hourly value), advanced cron and one-off reminder datetime. The timed picker offers the runtime's supported timezones, UTC, local time and the saved zone, including saved aliases. Save still calls `schedule.create` or `schedule.update`. `schedule.overview` and `schedule.context` remain the read/context commands. Existing parity entries for `ipc difm:schedules:request/save` and `route /schedules`, review, and host error handling are unchanged.
- Skipped Memory, Skills, External MCP, FileDrop, MentionAutocomplete, NotificationsTab, charts and panel-kit. The per-component export evidence, behavior that would be lost, and upgrade requests are in [Jini UI gaps](jini-requests-ui-swaps-2026-12-06.md). Kept Recharts because `ChatCharts.tsx` still uses it in chat, Playground and Views.
- No feature split, scaffolder, staging or composition work was needed for this renderer-only swap. The landed Tasks feature and the app's one dispatcher remain in use.

## Would Jini 0.7.8 unblock the skipped swaps?

Compared the published npm tarballs with the installed 0.7.6 export maps, declarations, and relevant implementations. This was an artifact review, not a dependency upgrade or an integration test. No skipped swap is unlocked by the version bump alone.

| Skipped swap | Unblocked by 0.7.8? | Published evidence |
| --- | --- | --- |
| Memory | No | `MemoryList`, `MemoryManualEditor` and `MemoryConnectedPanel` are unchanged. They still lack DIFM's candidate review, pinning, Trash and conversation scope actions. |
| Skills | No | Admin's public `Skills` and `SkillRow` keep the same standalone installation and management contract. No slots for DIFM's plugin-owned inventory, learned-skill review or Hermes import and capability grants. |
| External MCP | No | Both `ExternalMcpTab` and `ExternalMcpSettingsPanel` retain the same contracts and implementations. DIFM's vault references and readiness-dependent, per-tool none/read/write grants still have no matching surface. |
| FileDrop | No | `FileDropzone` and `useFileDropTarget` still expand dropped directories. There is no headless, disabled-aware capture target that can pass through the original native files without staging them. |
| MentionAutocomplete | No | The mention picker and command palette are unchanged. The mention picker still owns its textarea, trigger and selection. It cannot serve as DIFM's controlled reference picker without replacing its composer or selection behavior. |
| NotificationsTab | No | Unchanged browser permission, sound and test-banner flow. It still doesn't provide DIFM's trigger preferences, quiet hours, Electron settings or inbox-backed test action. |
| Charts | No | 0.7.8 adds cleanup error reporting in the chart runtime. `ChartHost` still needs a provider, and the inspected public packages still don't ship a compatible renderer. The fallback is a table. Keep Recharts. |
| Panel kit | No | `useFocusTrap` retains its element-ref API and target selectors. The version bump does not cover the app-wide modal delegation or the implicit summary, iframe and editor targets used by DIFM. |
| Untouched schedule controls | No | Same picker types and implementation, with no shipped picker stylesheet. Hourly still omits timezone, and neither cron nor one-off datetime is representable. The daily, weekdays and weekly swap remains valid on the current pin. |

## Verification

- Node 24.22.3 and the pinned pnpm 10.33.2. Frozen install passed.
- On the initial base (`d5c0ea32`), both a clean checkout and the R3b checkout failed the full gate on the same eight `why/lost-rationale` findings: one in the Design contract, six in the eval files, and one in the AINSEP companion. The FFmpeg-removal job restored those comments in `07a2db20`. R3b did not change those files.
- After `git pull --rebase origin codex/refactor` onto `78ebf5c2`, both `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed. Full gates covered 683 routes and IPC actions with zero parity classification errors, transport and turn-one tools, desktop and workspace typechecks, production builds, all ten feature packages, both ratchets, and 538 playbook fixture names. The eight strict rationale findings are gone.
- Main guard findings stayed at 614 before and after (1,022 total units in the unchanged allowance). The R1d error ratchet stayed at 343 findings (256 catch-uses-error, 14 specific-copy, 73 catch-reporter-copy). No drops, raised allowances or exemptions. The initial `guards:prepare` stopped at the eight strict branch findings and wrote no baseline changes.
- Single DOM smoke checked reopening Sunday with the saved timezone, committing Tuesday, and dismissing uncommitted changes with Escape while focus returned to the trigger. The emitted browser host on `localhost:5283` served the picker module and CSS. With a disposable profile, it refused unauthorized RPC, returned schedule context, and saved and reread the daily, weekdays, weekly, hourly, cron and one-off timings through the existing save and list path. These checks did not run a schedule.
- Cloud refused the bundled Playwright Chromium download (HTTP 403). No interactive visual check, real-engine chat, Electron run, test suite, evals, or journeys ran.

## Owner Mac check

Use disposable data and a separate profile. In the Schedules editor, choose **Daily or weekly** and try Daily, Weekdays and Weekly. Pick a weekday, time and timezone, choose Done, save and reopen. Check Escape with the picker open, Sunday and Saturday, the translated weekday tooltips, and light/dark appearance. Confirm that Hourly keeps its timezone, Advanced cron still accepts a cron expression, and Reminder still accepts a one-off datetime. Repeat the picker check in Spanish.

Use the **same exact prompt** in main Chat and in the docked side-panel chat, with a fresh disposable profile or a cleared test schedule between them:

> Create a paused desktop reminder called R3b Picker Check that repeats every Tuesday at 9:15 AM in America/Los_Angeles. The reminder text is “Check R3b.” Leave catch-up off. Ask me for approval before saving it, then tell me what cadence was saved. Do not run it now.

Approve the request in each surface. Open the resulting schedule in the editor and look for Weekly, Tuesday, 09:15 and America/Los_Angeles. Verify the schedule is paused and has no run.
