# Memory summary and Remember verification

Checked against `origin/main` at `8c0759484b2f878e3dbc4c52d6a96dd186895007`. Learning already auto-applied safe proposals and queued risky proposals. Memory still had the acceptance-only description and a renderer-only list. The chat renderer had no Learning receipt. Undo compared the submitted text with the normalized stored text, which differed for proposals with extra whitespace or CRLF line endings.

The Memory page and `memory.summary` share account-wide counts and the same preview read. Previews are limited to global memories so text scoped to one conversation stays in that conversation. Sensitive topics and detectable credentials, personal identifiers, and legacy prompt-injection text are omitted. The chat receipt describes the latest assistant reply. Older receipts are available through Learning.

## Verification

- The focused Learning tests on the baseline had 17 passes and 3 failures with the new regressions included. The new cases reproduced missing summaries, credential wording, and the normalized-text Undo failure.
- All 20 focused Learning tests passed after the fix.
- A browser-mode check with a disposable synthetic-engine profile verified the empty example, summary counts and previews, collapse, All saved, Candidates, Search focus, equivalent AI read, Saved and Undo, waiting for review, and the Secrets link. The fixture used its system Chromium fallback after Cloud blocked the Playwright browser download.
- Both synthetic-engine behavior tests passed, including shared summary output, credentials refusal, auto-save off, and required confirmation after an instruction was saved.
- Full Cloud gates and the quick check passed against the trusted `origin/main` base.
