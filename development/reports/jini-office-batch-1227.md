# PDF, document and XLSX drafts combined on `@jini-ai` 0.7.60

One branch in place of three old drafts. Each item is its own commit.

## PDF (PR #321)
The app's PDF engine, forms, signing and PDF assistant commands are Jini's (`@jini-ai/office/pdf`).
Details and the re-checked differences: `jini-pdf-1223.md`.

Checked against `main`:
- All 42 PDF commands have the same risk level, approval card and binding, human-only step, renderer
  approval and screen-only flag.
- Every command that takes a PDF refuses the assistant on an unshared file.
- Saved signing data reads back unchanged (`pdf-signing-saved-data.test.ts`).

Where the assistant can now do less, all from Jini 0.7.60:
- **Another signer's signing date.** `main` let `pdf.fill_fields` and `pdf.fill_and_sign` write a given
  date into another signer's "Date signed" box. Jini refuses. A person can still type it in the viewer.
- `pdf.inspect`, `fill`, `merge`, `split` and `extract` refuse an assistant call with no chat. Chat,
  messaging, scheduled and phone runs all have one.

## Documents (PR #250)
No code. `main` with 0.7.60 already does all of it:

| #250 added | Now provided by |
| --- | --- |
| Font, size and text color kept on reopen | Jini's editor; `document-format.test.ts` |
| `doc.format` size, color, highlight, line spacing | Jini's patcher; `document-format.test.ts` |
| `- [ ]` / `- [x]` become task items and go back to Markdown | Jini `fromMarkdown` / `toMarkdown` |
| `doc.read` shows task lists | `readDocument` on `main` |
| Ticks in DOCX and PDF | Jini writes box characters; an exported PDF rendered them with a fallback font |

PR #382 was not merged or copied.

## XLSX (PR #361)
Report only: `../xlsx-main-stall.md`.

## Pull-request CI steps, run in a Linux cloud session (Node 24.24.0)
| Step | Result |
| --- | --- |
| Install headless system dependencies | Pass |
| Enable pinned pnpm and locate the store | Pass |
| Install locked dependencies | Pass |
| Workflow failure-policy check | Pass |
| React hook findings | Pass: 0 new. The first run failed because the clone was shallow |
| Gates | Pass. The first run failed on the shallow clone and a leftover `packages/pdf/node_modules` |
| Guard fixtures | Pass |
| Install pinned Playwright Chromium (both jobs) | **Fail**: download refused (HTTP 403) for revision 1255 |
| Tool coverage | Pass with the preinstalled revision 1243: 563 of 563, 0 failures |
| Install FFmpeg | Pass |
| Full test suite | Pass with revision 1243: 1,877 of 1,877, none skipped |

The GitHub cache and artifact upload steps run only on GitHub. Package smoke is not a pull-request
check; its three steps were run because a package is deleted, and passed.

By hand, browser mode, throwaway profile: a PDF uploaded and opened, a typed signature was saved, the
three signature fonts loaded, no console errors. Not run: AI evals, macOS, Windows, real engine logins.
