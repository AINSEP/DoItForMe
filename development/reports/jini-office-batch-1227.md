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

### Where the assistant can now do less than on `main`
All from Jini 0.7.60. Measured by running one probe on `main` (`23cd8bb8`) and on this branch: existing
and newly placed date boxes across box label, assigned signer, other signers on the draft, selected
signer and saved signature; long blank-line searches; repeated Finish; calls without a chat; a source file
replaced during signing. The probe is not committed. 0.7.61 gave the same result in every case
(see below).

**1. Writing a given date** (`pdf.fill_fields`, and `pdf.fill_and_sign` with a saved signature).
A "signing date box" below is one with no label, or labelled "Date", "Date signed", "Date of signing" or
"Signature date". All of these were filled on `main` and are now refused with "Only the owner's own signing
date can be filled here":

| Box | Refused when |
| --- | --- |
| Another signer's "Date signed" (or other signing date box) | A signature is saved: always. None saved: the draft (its fields and selected signer) names two people |
| Another signer's date box with no label | Same as above |
| An unassigned signing date box, unlabelled or "Date signed" | A signature is saved: another signer has a field on the draft. None saved: the draft names two people |
| The owner's **own** signing date box (`pdf.fill_fields`) | No signature is saved and the draft names two people |

The same applies to a new date box placed on a printed blank with `placements`, whether the print beside it
is "Date signed:", "Signature date:", "Date:" or nothing. "Date of birth" and "Start date" boxes still fill.
A person can still type any of these dates in the viewer. The rule is unchanged here: the owner is deciding it.

**2. Blank lines in `pdf.find_text`.** One call now lists at most 200 blank lines and checkboxes. On a
12-page file with 30 blanks a page, `main` returned 360 IDs over 12 pages; this branch returns 200 over 7
pages and a row saying 160 were left out. The rest are reachable by searching one page at a time. Text
matches are still returned whole, and the viewer's find box is unaffected. On a single page the branch does
better: `main` silently kept 120 of 250, the branch lists 200 and pages to the rest with `lineOffset`.

**3. Repeating Finish with the same revision** now fails with "The signing draft changed". `main` returned
the signed draft again when the **owner** finished twice (viewer command, or the signing service). The
assistant's second `pdf.finish_signing` with the same revision failed this way on `main` too.

**4. Calls without a chat.** `pdf.inspect`, `fill`, `merge`, `split` and `extract` refuse an assistant call
with no chat. Chat, messaging, scheduled and phone runs all have one.

**5. A source file replaced while a signed copy is being written** is now refused ("The source PDF changed
while signing"). `main` saved the copy made from the bytes it had read.

The assistant can also do one new thing: `pdf.fill_and_sign` takes `dateFieldId`, an unassigned signing
date the owner has confirmed is theirs.

### JINI GAPs
- An option to list every blank line and checkbox in one `pdf.find_text` call (the 200 is a fixed constant;
  `maxFindTextChars` covers text only). The app does not reimplement the search.
- Start `signaturePromptTimeoutMs` when the owner chooses to open the viewer.
- Check the principal in `registerPdfAgentCommands`.

### Engine tests
The 138 tests that went with `packages/pdf` are back in `features/documents/fixtures/pdf/`, with their
fixtures and generator, and run in `pnpm test` against the published `@jini-ai/office/pdf`. Only the imports
and the three font locations changed; no assertion did. All 138 run. One import is not a public export
(the page loader used to render signatures), so the test loads that file from the installed package.
The generator's five dev dependencies moved to `features/documents`.

### `@jini-ai/office` 0.7.61
On public npm; `main` still pins 0.7.60, so the pins here are unchanged. In a throwaway copy with every
`@jini-ai` pin at 0.7.61, the date-box cases, the blank-line counts, the repeated Finish results and the
source-replaced refusal were identical to 0.7.60, and the 138 engine tests passed.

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
