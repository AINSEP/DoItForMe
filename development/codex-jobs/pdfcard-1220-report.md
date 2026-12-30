# PDF draft approvals, December 20

Base revision `5fd16d68` requested a card for `pdf.fill_fields`. The document tool registered its undoable draft mutation as external and provided a renderer approval binding. It now uses the existing local-reversible classification and the same revision-checked signing batch and recorded inverse.

## PDF commands with approval cards on the base

- Removed for `pdf.fill_fields`, including its flat-PDF place-and-fill path.
- Kept for `pdf.apply_saved_signature`, `pdf.fill_and_sign`, `pdf.finish_signing` when called from agent chat, and `pdf.import` when an agent supplies a local path.

The existing `pdf.create_signature` choice and human adoption gesture, `pdf.ask_field_value` answer prompt, and `pdf.export` owner destination picker still run. AcroForm draft fills, standalone field placement and edits, the viewer’s field clear action, and page rotation and reordering already ran without registry approval cards.

## Verification

- Original PDF suite on the base: 32 passed, 0 failed.
- Updated PDF suite on the base implementation: 28 passed, 6 failed. All six failures detected the draft fill’s approval card.
- Updated PDF suite with the fix: 34 passed, 0 failed, including explicit approval checks for applying a saved mark and finishing signing.
- Full desktop suite: 394 passed, 2 failed. Both layout failures also occur on the base because bundled Playwright Chromium is missing and its CDN is blocked in Cloud.
- Revised browser regression on the base: 0 passed, 1 failed because the draft fill requested approval. With the fix: 1 passed, 0 failed, including chat-level undo and subsequent signing.
- Full gates and quick checks passed. The final route parity note passed the parity check with 724 routes and IPC actions and 0 classification errors.
- Tool coverage passed all 141 tests on the base and with the fix. Catalog 603 (471 executable) | covered 471 | unavailable 132 | grandfathered 0 | failures 0.
