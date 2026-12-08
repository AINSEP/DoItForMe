# Tool behavior coverage · Group c · 2026-12-08

Branch `codex/rf-cov-c`, starting revision `1819cb6b12562108dfaf23849065c5d018b97be0`, guard base `910aa887ae81cd8b714d7655a9b59b2159320f5e`.

Group c exceptions **52 → 0**. Total exceptions **409 → 357**. The 52 Group c entries were deleted verbatim from the allowlist. The shared runner discovers `behavior*.test.mjs` and merges isolated per-file evidence so passing suites do not overwrite each other.

## Covered

| Flow | Exact tool IDs | Outcome checked |
| --- | --- | --- |
| Office document lifecycle | `doc.list`, `doc.open`, `doc.rename`, `doc.duplicate`, `doc.trash` | Listed IDs and references, the rendered editor route and recent timestamp, a content-preserving copy, and trash/restore of that copy only. |
| Document editing and export | `doc.import_files`, `doc.replace_section`, `doc.rewrite_selection`, `doc.format`, `doc.undo`, `office.export` | Imported Markdown and appended text from the selected files, changed one section and exact selection, formatted then undid the saved HTML change, and verified an exported Markdown artifact. |
| Office spreadsheet lifecycle | `sheet.create`, `sheet.list`, `sheet.open`, `sheet.read_range`, `sheet.set_range`, `sheet.add_rows`, `sheet.add_sheet`, `sheet.add_chart`, `sheet.format`, `sheet.recalc`, `sheet.undo`, `sheet.rename`, `sheet.duplicate`, `sheet.trash` | Checked cell values and formula caches, an added tab, persisted chart plus undo, XLSX currency styles and cell assignment, recalculation of an intentionally stale cache, and a copy-only trash. |
| Library spreadsheet analysis | `sheet.inspect`, `sheet.query`, `sheet.saveResult`, `sheet.setRange` | Checked inferred SQL types, ordered aggregates, exported CSV result bytes, and independently edited CSV copy bytes, with original and backup preserved. |
| PDF viewer | `pdf.import`, `pdf.list`, `pdf.open`, `pdf.find_text`, `pdf.set_view`, `pdf.view_state`, `pdf.rename` | Resolved an authorized Library reference without duplicating it, excluded the private backup, confirmed the viewer route and rendered page/zoom, checked page-scoped text and bounds, and persisted the target rename. |
| PDF form and page operations | `pdf.inspect`, `pdf.extract`, `pdf.fill`, `pdf.merge`, `pdf.split` | Checked metadata, AcroForm fields, extracted page text, filled draft PDF bytes, and merged/split text order including the flattened value, without changing the originals. |
| Signing draft and human boundary | `pdf.detect_sign_fields`, `pdf.add_fields`, `pdf.set_signer`, `pdf.update_field`, `pdf.remove_field`, `pdf.apply_saved_signature`, `pdf.finish_signing` | Checked a real candidate from PDF text, precise persisted geometry and signer changes, and actionable refusal at the human boundary. No mark, signed artifact, or audit was created. |
| OCR and extraction | `file.ocr`, `file.ocrState`, `file.extract_fields`, `file.extract_table` | Rasterized and recognized only the chosen page using real local OCR, then checked persisted field and table values and source bounds. The backup had no OCR or review state. |

## Bugs found and fixed

- `pdf.apply_saved_signature` treated a missing or ineligible saved mark as an internal incident. It now returns the app's typed `DIFM_HUMAN_REQUIRED` refusal, and the check verifies the next step opens the exact signing workspace without applying a mark (`features/documents/src/tools/pdf/signing-commands.ts:141`).
- `pdf.finish_signing` similarly hid the expected unfinished-fields or missing-mark validation behind an incident code. It now returns `DIFM_HUMAN_REQUIRED` too, with no signed copy or audit. Local finalization still enforces the same shared readiness check (`features/documents/src/tools/pdf/signing-commands.ts:121`, `features/documents/src/core/pdf-signing-service.ts:14`).

Remaining Group c exceptions **none**. Removed tools **none**. No Jini changes.

## Verification

- Before changes, `DIFM_GUARD_BASE=910aa887 pnpm run tool-coverage` passed with `Catalog 577 (427 executable) | covered 18 | unavailable 150 | grandfathered 409 | failures 0`.
- The focused pre-fix MCP run reproduced both signing refusals as generic incident messages.
- After changes, `DIFM_GUARD_BASE=910aa887 pnpm run tool-coverage` passed with `Catalog 577 (427 executable) | covered 70 | unavailable 150 | grandfathered 357 | failures 0`.
- `DIFM_GUARD_BASE=910aa887 pnpm run gates` and `pnpm run guards:fixtures` passed.
- The existing browser-snapshot capability gap remained unchanged. No evals, journeys, or demo-script cases ran.
