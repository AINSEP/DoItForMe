# Memory summary and Remember verification

Checked against `origin/main` at `8c0759484b2f878e3dbc4c52d6a96dd186895007`. Learning already auto-applied safe proposals and queued risky proposals. Memory still had the acceptance-only description and a renderer-only list. The chat renderer had no Learning receipt. Undo compared the submitted text with the normalized stored text, which differed for proposals with extra whitespace or CRLF line endings.

The Memory page and `memory.summary` share account-wide counts and the same preview read. Previews are limited to global memories so text scoped to one conversation stays in that conversation. Sensitive topics and detectable credentials, personal identifiers, and legacy prompt-injection text are omitted. The chat receipt describes the latest assistant reply. Older receipts are available through Learning.

## Verification

- The focused Learning tests on the baseline had 17 passes and 3 failures with the new regressions included. The new cases reproduced missing summaries, credential wording, and the normalized-text Undo failure.
- All 20 focused Learning tests passed after the fix.
- A browser-mode check with a disposable synthetic-engine profile verified the empty example, summary counts and previews, collapse, All saved, Candidates, Search focus, equivalent AI read, Saved and Undo, waiting for review, and the Secrets link. The fixture used its system Chromium fallback after Cloud blocked the Playwright browser download.
- Both synthetic-engine behavior tests passed, including shared summary output, credentials refusal, auto-save off, and required confirmation after an instruction was saved.
- Full Cloud gates and the quick check passed against the trusted `origin/main` base.

## PMEM2 CI follow-up

Merged `origin/main` at `d0eab15c` and verified its unchanged memory write-policy suite passed 10/10. The PR's credential scanner was already receiving NFKC-normalized input. The assertion failed because the new exception replaced the write-policy message with the user-facing Secrets copy. The credential check now owns normalization, and app callers continue to display Secrets guidance.

`memory.summary` now publishes usage notes alongside its empty-object example and validates the summary result. The regression checks discovery, rejection of extra input, and execution through the registry's read-only gateway.

| Check | Before fix | After fix |
| --- | --- | --- |
| Command conformance | 0 passed, 1 failed | 1 passed, 0 failed across both contexts. 469 exposed commands, zero quarantined commands, invalid examples, or invalid usage notes |
| Summary contract regression | 0 passed, 1 failed | 1 passed, 0 failed |
| Memory write-policy tests | 9 passed, 1 failed | 10 passed, 0 failed |
| Full desktop suite | 281 passed, 1 failed | 282 passed, 0 failed |
| Full tool coverage in Cloud | 48 passed, 77 failed. 75 failures were fixture startup or page-load timeouts | Both attempts stopped at catalog fixture startup, before running the suites |
| Full gates | Passed in CI run 50525319390 | Passed in Cloud. 724 routes and IPC actions with zero classification errors, 11 feature packages, and 536 playbook fixtures |
