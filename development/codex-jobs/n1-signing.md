# PDF signing verification

Item 1 was already committed. Item 2 now allows owner adoption before the first placement. For item 3, the parser and typed INPUT refusal already worked. The desktop guidance now requires surfacing the error and waiting for a correction.

Items 4–6 were already implemented. The field control and keyboard shortcuts share removal with the registry. Desktop PDF export uses Downloads and reports the path through the completion notice with Open folder. Viewer Back uses history with a PDFs fallback.

The workspace build, check:quick and 12 targeted tests passed across signing-autofill, pdf-signing-policy, PdfFields and downloads. The direct DOM test needed a temporary react-jsx configuration including test files. No live AI session, native save dialog, OS reveal, interactive navigation or full suite was run.

## PR coverage follow-up

After rebasing, the picker inventory, rescan and persisted selection passed unchanged. The PDF behavior test now checks the exact signed refusal at both revisions before verifying the fresh draft and prior audit. The first tool coverage run also identified a missing usage note for chat.retryApproval. After adding it and rebuilding the web host, `node development/tool-coverage/run.mjs` covered all 451 executable tools with zero failures. The report lists one separate demo gap for shared-tab inspection.
