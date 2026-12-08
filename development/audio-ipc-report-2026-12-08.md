# Audio IPC shutdown — December 8, 2026

- Branch `codex/rf-audio-ipc`, starting revision `7c55307eabbf780513443b65d9df5157b499cedd`.
- Implementation and regression tests `f395c750e68e08b7922c2a5aa34feaeb35797d47`. Guard comparison base `542a429859d44b80229a9b0820f9c331cae8f2be`.

## Findings

- **Voice IPC had a real cancellation bug.** The preload and browser bridge route Voice settings read/save, push-to-talk transcription and spoken replies through `difm:audio:request`. The dispatch wrapper names that boundary `ipc.difm.audio.request`, then the checked handler calls the matching `audio.*` registry command. A queued invocation could inspect a destroyed sender's native frame before its closure was known and return `INTERNAL_ERROR` from the IPC boundary. Separately, if shutdown overlapped vault credential resolution, the command could turn the rejected lookup into a missing-credential error before checking the abort signal. That produced `INTERNAL_ERROR` at `audio.transcribe`, propagated across the IPC boundary. The tests reproduce both paths. They do not establish which path produced either December 7 incident.
- **Meetings could lose recording data.** M4's bundled Meetings plugin owns the `Recorder` and uses separate `difm:recording:*` wires. The renderer keeps microphone data until it hands the final clip to main, where the recorder saves it to Library. Normal window destruction caused renderer `pagehide` and recorder disconnect to abort an unsaved capture. Explicit app quit called recorder close, which sent `discard` for an active capture and did not wait if a Library write had already begun. The latter was a race with storage teardown. This is independent of the Voice IPC incidents, which are not evidence of a lost meeting. Push-to-talk is an ephemeral text draft, not a Library recording. The capture helper releases microphone tracks in its `finally` block.

## Fix

- Closing or destroyed voice senders and app shutdown now yield `{ status: 'cancelled', code: 'DIFM_CANCELLED' }`. Pending calls check cancellation after vault I/O and before touching its results. The renderer handles that reply as a no-op. The provider receives the abort signal, and live provider errors still produce incidents. An opened replacement window gets a fresh lifetime.
- On ordinary desktop close, the window stays alive while Meetings stops capture, receives final bytes and finishes the Library write. App quit cancels voice requests, awaits the same Meetings flush and then drains the remaining services before closing storage. A write already in progress is awaited even if the sender disconnects. Existing capture deadlines and failure handling still apply. Forced renderer/process loss before byte handoff or a failed Library write cannot be recovered by this orderly-close path.
- No controls, command IDs or parity entries changed. No Jini changes are needed. No guard allowances, ceilings or baselines changed.

## Verification

- Node 24.22.3 and pnpm 10.33.2. `pnpm install --frozen-lockfile` and `pnpm run build:workspaces` passed.
- `node --conditions=@difm/source --import tsx --disable-warning=ExperimentalWarning --test apps/desktop/src/main/audio.test.ts apps/desktop/src/main/meeting-shutdown.test.ts`
  - Before the fix, the initial six cases reported `pass 1 / fail 5`. The two mid-vault shutdown cases and the queued destroyed-frame case returned `INTERNAL_ERROR`. The active recorder emitted `discard` instead of `stop` and the in-progress write did not delay close.
  - After the fix, the expanded run reported `pass 9 / fail 0` against both source and built workspace exports. It verifies the typed response without an incident, live provider failure reporting, provider abort and successful reopen, repeated window-close requests, and an exact byte match at the Library boundary before closure.
- `DIFM_GUARD_BASE=542a429859d44b80229a9b0820f9c331cae8f2be pnpm run gates` passed. Parity checked 694 routes and IPC actions with zero classification errors. Typecheck, the Electron and web builds, the transport and feature checks, and the 538-name playbook fixture check passed. R1d findings were unchanged at 224 / 13 / 67, and storage remained at 52 store sites, 108 schema entries, zero raw transactions and zero raw statements.
- `pnpm run guards:fixtures` passed. It confirmed the negative fixtures for boundary edges, binds, renames, debt, CSS, feature TSX, rationale, error handling and storage.
- The bundled Chromium headless-shell download was blocked with HTTP 403 by the Cloud network policy, so a browser-mode hand-check was not run. No headed Electron, Mac, demo-script cases, evals, or journeys were run. A remaining native check is to close and quit while a real Meetings capture is active, reopen and play back the saved Library item.
