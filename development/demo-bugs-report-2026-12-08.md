# Demo bug fixes · December 8, 2026

## Revisions and scope

- Demo fixture parent and `origin/codex/rf-demo-cloud-run`: `bc9c57bee466b5741cd215a94b088f2f105cd6a3`.
- Starting `origin/codex/rf-demo-bugs`: `c49b8b0bc3cd557478271df25e533a8b9dad372f`. Its only change from the demo fixture parent was the job brief.
- Implementation: `68b80e98fc683b99f1e0f007ba4b109af1214897`.
- Guard base: `e480c10e6cf8fc4903a0c275b5eb2db0efee37b4`.

## Red and green output

Built the pinned workspaces with `pnpm run build:workspaces` before running the original regressions. The snippets below are the assertion failures and test-runner pass lines, with timings omitted.

1. **Reminder audit risk**

   ```text
   ✖ a reminder awaiting approval is audited with its actual destructive risk
   +     risk: 'external',
   -     risk: 'destructive',
         state: 'started'
   ✔ a reminder awaiting approval is audited with its actual destructive risk
   ```

   The registry logs `started` with the prepared risk before asking for approval. Unprepared attempts retain their declared risk in the audit.

2. **Exact delivery retry**

   ```text
   ✖ an assistant can request retry of a specific failed delivery without rerunning the reminder
   AssertionError: the same scoped retry action must be available to chat, with owner approval
   actual: true, expected: true, operator: 'notStrictEqual'
   ✔ an assistant can request retry of a specific failed delivery without rerunning the reminder
   ✔ owner approval retries only the original delivery receipt and does not create a scheduler run
   ```

   Chat can look up the run ID via `schedule.history` and call `schedule.retryDelivery` with owner approval. The History button still uses the same registry action. The integration check covers decline and acceptance, the unchanged receipt ID and channel, the untouched decoy delivery, and unchanged scheduler runs.

3. **Reopen this chat’s exported PDF**

   ```text
   ✖ a PDF exported into this chat can be opened without granting access to another chat
   AssertionError: Expected values to be strictly equal:
   false !== true
   ✔ a PDF exported into this chat can be opened without granting access to another chat
   ✔ private PDF decoys stay inaccessible even when one is an Office export in a different chat
   ```

   The existing Library visibility check must resolve the `office-export` in the current chat or under an existing explicit grant. Added refusal checks for a different chat’s Office export and an unrelated, unshared Library PDF.

4. **Show the Sheets result at `Expenses!B6`**

   ```text
   Recorded assertion: The scripted assistant must show the exact renderer selection, even before any supplemental user check
   + 'failed'
   - 'verified'
   ✖ a Sheets write saves Expenses!B6 and selects that worksheet and cell in the mounted editor
   + 'Summary'
   - 'Expenses'
   ✔ a Sheets write saves Expenses!B6 and selects that worksheet and cell in the mounted editor
   ```

   The committed recorded-state check stayed unchanged as historical evidence. The live integration invokes `sheet.set_range` through the registry, verifies the saved `=SUM(B2:B5)` and cached `105` in `Expenses!B6`, and checks that the mounted Chromium/Univer editor selects and publishes `Expenses!B6` without manual input. The `Summary!B6` sentinel stays `999`.

5. **Preserve exact Slides artwork pixels**

   ```text
   ✖ the Chromium slide export raster preserves an opaque PNG swatch exactly
   AssertionError: the slide export raster must not perturb its original solid color
   actual: [ 174, 33, 42 ], expected: [ 174, 32, 42 ]
   ✔ the Chromium slide export raster preserves an opaque PNG swatch exactly
   ```

   Slide capture embeds a lossless PNG without thumbnail resizing or JPEG encoding. Direct thumbnail consumers still use JPEG. The original screenshot assertion still checks `[174, 32, 42]`. The test now also extracts and samples the embedded PNG from a real PPTX.

## Verification

- Original red runs used `node --conditions=@difm/source --import tsx --test development/evals/demo-cloud-run-2026-12-08/regressions/*.mts` before adding the live Sheets test, and `node development/evals/demo-cloud-run-2026-12-08/regressions/workbook-selection.mjs development/evals/demo-cloud-run-2026-12-08/cases/sheet-dock.json` for the recorded Sheets failure. The live Sheets regression was also run against the branch before its fix. It runs in a separate plain Node process because the TSX hook loaded both Univer module variants and prevented formula calculation.
- `pnpm test` now runs the existing desktop suite plus the seven targeted checks through `pnpm run test:demo-regressions`. All seven targeted checks passed. The existing desktop suite reported 20 passes and 13 failures in chat IPC, chat surface/transport loading, inventory and navigation. A separate checkout of the unmodified `c49b8b0b` reported the same 13 failures by test name. Those tests were left unchanged.
- `DIFM_GUARD_BASE=e480c10e6cf8fc4903a0c275b5eb2db0efee37b4 pnpm run gates`: passed. Parity reported `694 routes and IPC actions, 0 classification errors`. Desktop and web builds, guard checks and the playbook fixture check all completed.
- `pnpm run guards:fixtures`: passed. It confirmed the negative guard diagnostics and exact case metadata without launching an eval.
- Node 24.22.3, pnpm 10.33.2, Chromium 156 (headless), FFmpeg 7.1.5. No demo-script cases, evals, journeys, headed runs, Mac checks, real engine or owner accounts, or changes to Jini, security storage, or guard allowances. Signed-in and Mac demo coverage remains outside this job.
