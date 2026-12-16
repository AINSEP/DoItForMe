# DIFM-16 audit: Flat PDFs - the AI must place and fill every field except the signature

- **Repo / base:** DoItForMe, `main` (`3a4dff52`; this checkout is `savant/difm-16-c1215` at `eef05dae`).
- **Kind:** audit/plan. No source file was edited. This document is the only output.
- **Owner request:** `todos.md:120` - "The AI must fill EVERYTHING except the signature itself, on any form: dates (today by default), name, address, email, phone, checkboxes. On flat PDFs with no form fields (e.g. vendor set-up forms, NDAs) it must find the blanks, place the fields itself, and fill them in the same single approval. It must never tell the owner to type a date by hand."
- **Named evidence:** `features/documents/src/adapters/pdf/signing-fields.ts`, `features/documents/src/tools/pdf/signing-questions.ts`.
- **Method:** read-only code reading of the PDF signing path, agent guidance, evals and fixtures. No test was run (this checkout has no `node_modules`; nothing was changed that could be tested).

## Current flat-PDF pipeline (what exists today)

1. `pdf.find_text` (`features/documents/src/tools/pdf/view-commands.ts:91-117`) returns text runs and blank lines from the layout reader. Lines are underscore runs and painted rules; each line gets a `blankId` (`view-commands.ts:103-106`, `features/documents/src/adapters/pdf/signing-blanks.ts:4`).
2. The AI has to match each blank to a nearby label and choose a `kind` itself.
3. `pdf.fill_fields` / `pdf.fill_and_sign` take `placements` of `{ blankId, kind, signer, label?, required?, dateFormat?, value? }` (`features/documents/src/tools/pdf/signing-schemas.ts:29-32`, `:57-61`).
4. `resolveBlank` (`features/documents/src/tools/pdf/signing-placements.ts:7-14`) resolves the blank geometry and nudges the field clear of printed text.
5. `planSigningBatch` (`features/documents/src/adapters/pdf/signing-fields.ts:200-222`) creates the fields in one draft revision. A date placement with no value defaults to today (`signing-fields.ts:210`). The same approval covers values, saved marks and the signed copy (`features/documents/src/tools/pdf/signing-batch-commands.ts:99-114`).

So the batch/approval plumbing already exists. The gap is the step-2 "find the blanks and their labels" work, which is currently pushed onto the model, plus a missing signature-line guard and test coverage.

## Findings

| ID | Severity | Finding |
| --- | --- | --- |
| F1 | High | Blank rows carry no label; labels and blanks are unrelated rows. |
| F2 | High | No label-to-kind inference; every placement must be classified by the model. |
| F3 | High | Checkbox blanks on flat PDFs are not discoverable (small boxes are dropped). |
| F4 | High | Nothing stops a text/date field on the signature line (or a mark on a name line). |
| F5 | Medium | Date defaulting is inconsistent, under-described, and the AI is invited to ask for dates. |
| F6 | Medium | `pdf.update_field` apply ignores a supplied `name` value. |
| F7 | Medium | Checkbox placements default to `required: true`, so an unchecked box is refused. |
| F8 | High | No fixture/test covers the acceptance (every labelled blank, signature-only line, today default). |
| F9 | Medium (design call) | Scanned flat PDFs cannot be placed at all: OCR returns words, never blanks. |
| F10 | Medium | `pdf.detect_sign_fields` covers only signature/date and is disconnected from the batch. |
| F11 | Low | `near` is the whole 80-char run and line bounds have no height. |

---

### F1. Blank rows carry no label, so the AI cannot reliably match a blank to its label (High)

**Evidence**

- `packages/pdf/src/adapters/page-layout.ts:93` - the only label-like data on a line is `near`, set only for underscore runs, and it is the whole run text sliced to 80 characters, including text *after* the blank.
- `packages/pdf/src/adapters/page-layout.ts:108` - painted rules are returned as `{ source: 'rule', x, y, width }`: no `near`, no label.
- `packages/pdf/src/form-types.ts:36` - `PdfLayoutLine.near` is optional and there is no label field.
- `features/documents/src/tools/pdf/view-commands.ts:103-106` - `pdf.find_text` maps each line to `{ page, text: line.blank ?? '', source, near: line.near, blankId, bounds }`. Rule rows come back with `text: ''` and `near: undefined`.
- `features/documents/src/adapters/pdf/signing-blanks.ts:18-27` - the blank position is pure geometry; the label is never consulted.
- The existing flat test hides the problem: the fixture draws label runs and rule lines separately (`features/documents/src/tools/pdf/signing-autofill.test.ts:30-37`) and the test maps six values to seven blanks by array index (`signing-autofill.test.ts:443-452`).
- Guidance assumes this matching is easy and even forbids the only way to do it: `apps/desktop/src/main/desktop-agent-turn-policy.ts:103` says "use pdf.find_text to identify blanks and nearby labels" and "Do not estimate coordinates for blanks"; `plugins/agent/difm-playbook/skills/difm-playbook/references/pdfs.json:4` says "never do coordinate math".

**Why it matters:** on a real NDA or vendor form the model must align every rule's `y` with every label's `y` to decide which value goes where. That is exactly the coordinate math the guidance forbids, and a single row offset puts the address on the date line. The acceptance ("every labelled blank gets a placement") cannot be reliably met this way.

**Fix:** U1.

---

### F2. No label-to-kind inference; every placement must be classified by the model (High)

**Evidence**

- `features/documents/src/tools/pdf/signing-schemas.ts:29-32` - `kind` is required on a placement; there is no inference.
- `packages/pdf/src/signing.ts:1-5` - the kinds (`signature`, `initials`, `date`, `name`, `text`, `checkbox`, `email`) and labels exist, but nothing maps printed words to them.
- `packages/pdf/src/adapters/signing-text.ts:7-8` - the only label vocabulary in the codebase is `signatureLabel` and `dateLabel`, local to `detect_sign_fields`.
- `packages/pdf/src/adapters/signing-text.ts:36-41` - only signature and date runs are detected.
- `packages/pdf/src/signing-placement.ts:52-58` - `nearbyLabel` looks left only to size a signature; it never classifies.
- `features/documents/src/tools/pdf/signing-commands.ts:122-131` - `pdf.detect_sign_fields` is the only label-based proposal and returns `PdfSigningSuggestion` whose kind is `'signature' | 'date'` (`packages/pdf/src/signing.ts:76-80`).

**Why it matters:** "Name", "Email", "Phone", "Address", "Date", "Checkbox" and checkbox option text get no structured hint. The model has to guess the kind from raw runs, and a wrong guess is only visible in the approval card after the plan is built.

**Fix:** U2.

---

### F3. Checkbox blanks on flat PDFs are not discoverable (High)

**Evidence**

- `packages/pdf/src/adapters/page-layout.ts:107` - a painted path becomes a line only when it is at least 6% of the page wide; a 10 pt checkbox square is ~1.6% and is dropped.
- `packages/pdf/src/adapters/page-layout.ts:86-97` - text lines are only `_{3,}` runs; a printed "☐" or "[ ]" is not a blank.
- `features/documents/src/tools/pdf/signing-autofill.test.ts:450-452` - the only checkbox case uses a full-width rule as the checkbox, not a box.
- `packages/pdf/src/adapters/pdf-lib-signing.ts:146-150` - once placed, a checkbox renders as a drawn tick, so the kind is real and useful; the problem is only finding the blank.

**Why it matters:** vendor forms print boxes, not underscores. Without a blank the AI must either estimate coordinates (forbidden by the guidance) or ask the owner. The acceptance explicitly lists checkboxes.

**Fix:** U5 (small design choice; see "Design calls").

---

### F4. Nothing prevents a text/date field on the signature line, or a mark on a name line (High)

**Evidence**

- `features/documents/src/tools/pdf/signing-placements.ts:7-14` - `resolveBlank` validates the blankId, `dateFormat` and clear space only. Any `kind` is accepted on any blank.
- `features/documents/src/adapters/pdf/signing-fields.ts:206-216` - placements are created with any kind; the only kind rule is that a mark cannot carry a value (`:211-213`).
- `packages/pdf/src/adapters/signing-text.ts:7` - the signature-line vocabulary exists but is not exported or reused.
- `features/documents/src/adapters/pdf/signing-fields.ts:162-170` - the approval rows just print `label ?? pdfSigningLabels[kind]`, so a "Date signed" row on the signature line looks legitimate.

**Why it matters:** the acceptance test "nothing is placed on the signature line except the signature" cannot pass. A model can put today's date, the owner's name or the address on the signature line, and the owner approves it because the card looks normal.

**Fix:** U4.

---

### F5. Date defaulting is right in the planner but inconsistent and under-described, and the AI is invited to ask for dates (Medium)

**Evidence**

- `features/documents/src/adapters/pdf/signing-fields.ts:210` - a date placement with no value defaults to today (good).
- `features/documents/src/tools/pdf/signing-commands.ts:115-118` - `pdf.signing_state.today` uses the workspace time zone when present.
- `features/documents/src/adapters/pdf/signing-fields.ts:40-44` - the placement default uses the machine's local time zone. Near midnight, or with a workspace time zone different from the machine, the two disagree by a day.
- `features/documents/src/tools/pdf/signing-batch-commands.ts:101` - the `pdf.fill_and_sign` description never says dates default to today (`pdf.fill_fields` does at `:81`).
- `features/documents/src/tools/pdf/signing-questions.ts:40-54` - `pdf.ask_field_value` accepts any empty non-mark field, including a date; a date gets a free-text card with no "today" option and no today in the prompt (`:47-49`).
- `apps/desktop/src/main/desktop-agent-turn-policy.ts:103` - "On a date INPUT error, show the validation message to the user and ask for a corrected date." (The policy test at `apps/desktop/src/main/pdf-signing-policy.test.ts:6-17` pins this wording.)
- `plugins/agent/difm-playbook/skills/difm-playbook/references/pdfs.json:4-5` - playbook text says to ask for unknown values, with no date exception.

**Why it matters:** the default is correct but the model can still ask the owner for the signing date (`ask_field_value` or chat) and the two "today" sources can disagree.

**Fix:** U6.

---

### F6. `pdf.update_field` apply ignores a supplied `name` value (Medium)

**Evidence**

- `features/documents/src/adapters/pdf/signing-fields.ts:83-85`:
  `const value = field.kind === 'checkbox' ? Boolean(input.checked) : field.kind === 'date' ? input.text ?? localSigningDate(at) : field.kind === 'name' ? field.signer : input.text;`
- `features/documents/src/tools/pdf/signing-schemas.ts:42-43` - the `apply` change accepts `text`, so callers may legitimately send one.

**Why it matters:** applying a Name field with explicit text silently writes the signer name instead. On a flat form where the signer is empty, it writes an empty value and is refused with a misleading error.

**Fix:** U7.

---

### F7. Checkbox placements default to `required: true`, so an unchecked box is refused (Medium)

**Evidence**

- `features/documents/src/tools/pdf/signing-schemas.ts:29-30` - `required: z.boolean().default(true)` on a placed blank.
- `features/documents/src/adapters/pdf/signing-fields.ts:55-58` - `checkboxValue` throws "Select the required checkbox to continue." when `required && !checked`.
- `features/documents/src/tools/pdf/signing-autofill.test.ts:91` - the fill test passes `required: false` for its checkbox; `:450` passes `true` and a true value.

**Why it matters:** to record "this box is not ticked" the model must know a hidden default and pass `required: false`. Otherwise the whole approval fails with an error that does not mention the default. A flat form's printed boxes have no known requiredness.

**Fix:** U8.

---

### F8. No fixture or test covers the acceptance (High)

**Evidence**

- `features/documents/src/tools/pdf/signing-autofill.test.ts:27-40` - the flat fixture is generated in memory; there is no blank flat fixture on disk.
- `features/documents/src/tools/pdf/signing-autofill.test.ts:438-466` - six placements mapped to seven blanks by index; the label `of` gets the signer name (`:32`, `:444-452`) and the `Wide W words` blank gets nothing.
- `evals/scenarios/pdf-signing-autofill.json:41-96` and `:249-304` - the AI eval cases pre-place all four fields with `pdf.signing.update`, so they never exercise flat placement.
- No `evals/fixtures/pdfs/` exists (`evals/fixtures/` holds demo/eval helpers only); the only PDF fixtures are `packages/pdf/fixtures/*.pdf`, generated by `packages/pdf/fixtures/generate.mjs`, and none is a labelled flat form (`generate.mjs:104-137`). `todos.md:128` names `evals/fixtures/pdfs/` as the intended home.
- No test asserts that a placement with no date value defaults to today (the only date-default test is the invalid-date refusal, `signing-autofill.test.ts:513-525`).
- No test asserts that the signature line only accepts the signature.

**Why it matters:** flat-PDF regressions are invisible today, and the acceptance criteria cannot be verified.

**Fix:** U9.

---

### F9. Scanned flat PDFs cannot be placed at all (Medium, design call)

**Evidence**

- `features/documents/src/tools/pdf/view-commands.ts:75-89` - OCR results are words only (`ocrRuns`), mapped as `source: 'ocr'` matches with no `blankId`.
- `features/documents/src/tools/pdf/view-commands.ts:108-114` - OCR only runs when the page has no text and a query is given.
- `features/documents/src/adapters/pdf/page-reader.ts:41-94` - the OCR outcome is `{ page, words[] }`; no lines or blanks are derived.
- `packages/pdf/src/adapters/page-layout.ts:136-141` - the layout reader has no text for an image-only page, so no line exists to anchor a placement.
- `plugins/agent/difm-playbook/skills/difm-playbook/references/pdfs.json:4` - guidance says "Use pdf.find_text or OCR to read labels", but OCR cannot produce a `blankId`.

**Why it matters:** image-only NDAs and forms get no placement at all. Per the item, OCR is an example of a design call, so this is audit-only.

**Fix:** U10 (design).

---

### F10. `pdf.detect_sign_fields` covers only signature/date and is disconnected from the batch (Medium)

**Evidence**

- `packages/pdf/src/signing.ts:76-80` - suggestion kind is `'signature' | 'date'`.
- `packages/pdf/src/adapters/signing-text.ts:36-41` - only signature and date runs are proposed; the date needs "signed/signing" or a signature on the same row.
- `features/documents/src/tools/pdf/signing-commands.ts:122-131` - detect returns suggestions; the AI then needs `pdf.add_fields` (`signing-commands.ts:43-47`) before filling.
- `apps/desktop/src/main/desktop-agent-turn-policy.ts:103` - guidance only mentions detect for "a signature or date row without a line".

**Why it matters:** rows without a printed line for Name/Email/Phone/Address/checkbox have no anchor at all. Extending this detector is the natural way to cover them without a `blankId`.

**Fix:** U11 (depends on U2).

---

### F11. `near` is the whole 80-char run and line bounds have no height (Low)

**Evidence**

- `packages/pdf/src/adapters/page-layout.ts:93` - `near: run.text.slice(0, 80)`; two blanks in one run share it, and text after the blank is included.
- `packages/pdf/src/adapters/signing-text.ts:14-15` - `guideFor` depends on the exact `near` string, so changing it needs care.
- `features/documents/src/tools/pdf/view-commands.ts:105` - line bounds are `{ x, y, width, height: 0 }`.

**Why it matters:** `near` is usually just the underscores when the label is a separate text item, and it is ambiguous when several blanks share a run. The real blank rect (with height) is only known after `resolveBlank`.

**Fix:** keep `near` unchanged for compatibility; add a separate `label` in U1.

---

## Design calls

- **OCR label/blank detection (F9/U10).** Turning OCR words into blank anchors needs product decisions: confidence thresholds, how to cluster words into rows, whether an OCR-placed field may ever go into an approval without the owner seeing the page, and how to keep blank IDs stable. Recommend an owner decision before code. The current OCR is also capped at 8 new pages per call and 60 s (`features/documents/src/adapters/page-reader.ts:5-7`, `:80-94`).
- **Checkbox box detection (F3/U5).** A conservative deterministic rule (small, roughly square painted rect 6-24 pt; or the text glyphs "☐", "□", "[ ]", "○") is implementable, but which shapes count as a checkbox rather than a table cell or a radio button is a small product choice. Recommend checkbox squares plus the glyphs only, labelled from the text on their right.

Everything else in the plan (label association, kind inference, signature-line guard, date consistency, tests) is deterministic and needs no design decision.

## Fix plan (small independent units)

Each unit is shippable on its own; dependencies are listed.

### U1 - Attach an explicit label to every blank line (no design call)

- **Files:** `packages/pdf/src/form-types.ts` (add `label?: string` to `PdfLayoutLine`), `packages/pdf/src/adapters/page-layout.ts` (`underscoreLines`, `ruleLine`/`readPageLayout`), `packages/contracts/src/documents-pdf.ts` (`PdfFindMatch.label`), `features/documents/src/tools/pdf/view-commands.ts` (return `label`).
- **Approach:** one small helper in `page-layout.ts` that, for a line, finds the nearest readable run on the same row to the left (gap <= a few points), else above, else to the right; normalize whitespace and cap at 120 chars. For underscore lines prefer the text before the underscore segment in the same run. Leave `near` untouched (F11).
- **Tests:** add cases to `packages/pdf/fixtures/pdf.test.mjs` (the package's only test entry, `packages/pdf/package.json:35`) on a generated page with "Address" + rule and "Date signed: ____" asserting the exact labels; `features/documents/src/tools/pdf/signing-autofill.test.ts` asserting every agreement-fixture blank row has a label.
- **First line of defence for:** F1, part of F11.

### U2 - Classify labels into signing kinds (no design call)

- **Files:** new `packages/pdf/src/signing-labels.ts` exported from `packages/pdf/src/index.ts`; `features/documents/src/tools/pdf/view-commands.ts` to add `suggestedKind` to line rows; contract type.
- **Approach:** ordered regex table returning `PdfSigningKind | undefined`: signature ("signature", "sign here", "authorized sign"), initials, date ("date", "dated", "day/month/year"), email, phone, address, name ("print name", "name" without "company/bank of"), checkbox ("check", "accept", "agree", "terms", "yes/no", box glyphs), text. Return `undefined` when unsure rather than `text`. Reuse it in `signing-text.ts` so the detect vocabulary is not duplicated.
- **Tests:** table-driven test with the acceptance labels plus negatives ("Name of bank" is not the signer's name, "Invoice date" is still a date). Put it in `features/documents/src/tools/pdf/signing-autofill.test.ts` (already exercised with tsx) or add it to `packages/pdf/fixtures/pdf.test.mjs` and export the classifier from the package.
- **Depends on:** U1 for the label text (the classifier itself is independent).

### U3 - Placements can omit `kind` and inherit label, kind and date format

- **Files:** `features/documents/src/tools/pdf/signing-schemas.ts` (`placedBlank.kind` optional, `dateFormat` refine), `features/documents/src/tools/pdf/signing-placements.ts` (`resolveBlank`).
- **Approach:** in `resolveBlank`, when `kind` is omitted, infer it from the blank's label via U2; refuse with `INPUT` when there is no label and no kind. Fill `label` from the blank label when the caller omitted it, so the approval row is meaningful (`signing-fields.ts:162-170`). Refuse `dateFormat` on a non-date placement (already at `signing-placements.ts:10`).
- **Tests:** agreement fixture: one `pdf.fill_fields` call with `{ blankId, value }` only, asserting field kinds/labels in the draft; unknown label without kind is refused.
- **Depends on:** U1, U2.

### U4 - Signature-line guard: the signature line only accepts the signature

- **Files:** `features/documents/src/tools/pdf/signing-placements.ts` (`resolveBlank`), `features/documents/src/adapters/pdf/signing.ts` (`fieldPlacer`, `:89-104`, for direct-coordinate fields with a label), `features/documents/src/tools/pdf/signing-commands.ts` (`pdf.update_field` path `:48-65`).
- **Approach:** classify the blank's label (U2). If it is signature/initials-like and the placement kind is not a mark, refuse `INPUT` with a clear message. If the placement is a mark and the label classifies as a clearly non-mark field (date/email/address/phone/checkbox), refuse and name the label. Unknown labels stay allowed. Keep the existing no-value-for-marks rule (`signing-fields.ts:211-213`).
- **Tests:** on the W-9 row fixture (`signing-autofill.test.ts:598-608`): text on the "Signature of U.S. person" blank refused; signature on the "Date" blank refused; signature on the signature blank allowed. Same through `pdf.add_field` with the label and coordinates.
- **Depends on:** U2.

### U5 - Detect checkbox boxes as blanks (small design call, see above)

- **Files:** `packages/pdf/src/adapters/page-layout.ts` (`ruleLines`, new line source), `packages/pdf/src/form-types.ts`, `packages/contracts/src/documents-pdf.ts`, `features/documents/src/adapters/pdf/signing-blanks.ts` (`lineSize`/`onLine` need a sane default for a box), `features/documents/src/tools/pdf/view-commands.ts` (source in rows).
- **Approach:** in the path walker, also emit `{ source: 'box', x, y, width, height }` for roughly square painted rects 6-24 pt per side; emit a box line for text runs that are only "☐"/"□"/"[ ]"/"○". Label from the text to the right. `blankId` already hashes x/y/width; keep the id stable.
- **Tests:** generated flat fixture with a drawn box + "I agree" label: `pdf.find_text` returns a box row, and a checkbox placement on it succeeds and renders a tick in the signed copy.
- **Independent.**

### U6 - One date source and never ask for a signing date

- **Files:** `features/documents/src/tools/pdf/signing-batch-commands.ts` (`readBatch` passes the caller's workspace `today`), `features/documents/src/core/pdf-signing-service.ts` (`SigningBatchTarget`), `features/documents/src/adapters/pdf/signing.ts` (`plan`, `:195-198`), `features/documents/src/tools/pdf/signing-batch-commands.ts:101` (describe the default), `features/documents/src/tools/pdf/signing-questions.ts:40-54` (date fields: offer today, never a bare free-text ask), `apps/desktop/src/main/desktop-agent-turn-policy.ts:103`, `plugins/agent/difm-playbook/skills/difm-playbook/references/pdfs.json:4-5` (both locales), `apps/desktop/src/main/pdf-signing-policy.test.ts`.
- **Approach:** pass the same `today` used by `pdf.signing_state` into `planSigningBatch` (fall back to `localSigningDate`). Add "Dates default to today" to the `pdf.fill_and_sign` description. For `pdf.ask_field_value` on a date field, include today as a choice and never ask the owner to type the date. Reword the guidance: ask for a corrected date only when the owner supplied it and it failed validation; never ask for the signing date.
- **Tests:** planner test that a date placement with no value equals the workspace today (cross a time-zone boundary to prove the source); policy test pinning the new wording; ask-field test for a date field.
- **Independent.**

### U7 - Use a supplied name text when applying a Name field

- **Files:** `features/documents/src/adapters/pdf/signing-fields.ts:83-85`.
- **Approach:** `field.kind === 'name' ? input.text ?? field.signer : input.text` (and keep the empty-signer refusal readable).
- **Tests:** `signing-autofill.test.ts`: apply a name field with `text: 'Example LLC'` and assert the stored text, plus the no-text fallback to the signer.
- **Independent.**

### U8 - Checkbox placements without an explicit `required`

- **Files:** `features/documents/src/tools/pdf/signing-schemas.ts:29-30`, `features/documents/src/adapters/pdf/signing-fields.ts:55-58`.
- **Approach:** default `required` to `false` for a placed checkbox (a flat form's printed box has no known requiredness), or at minimum name the default in the refusal ("pass required: false to record an unticked box"). Prefer the default change; keep marks and text at `true`.
- **Tests:** place an unchecked checkbox with no `required` and assert it is stored and appears as "Unchecked" in the review.
- **Independent.**

### U9 - Blank flat fixture and the acceptance tests

- **Files:** `packages/pdf/fixtures/generate.mjs` (new `flat-form.pdf`, blank, with labelled underline/rule/box blanks and a signature line) or a generated fixture inside `features/documents/src/tools/pdf/signing-autofill.test.ts` in the existing style (`:27-40`, `:536-562`); `features/documents/src/tools/pdf/signing-autofill.test.ts`.
- **Fake profile constant:** `{ name: 'Sam Rivera', address: '100 Example St', email: 'sam@example.com', phone: '555-0100' }`.
- **Assertions:**
  1. every printed label has a blank row with that label (U1) and a `suggestedKind` (U2);
  2. placements built from the rows (no manual index map) fill every non-signature blank in one `pdf.fill_and_sign` call, the date equals today, and the signature blank holds only the mark;
  3. a text placement on the signature blank is refused (U4) and no text field's rect intersects the signature line;
  4. an unticked checkbox with no `required` is stored (U8);
  5. a placement with no date value defaults to today (U6).
- **Note:** `evals/fixtures/pdfs/` does not exist; the existing PDF test fixtures live in `packages/pdf/fixtures/`. Either create the eval fixture directory deliberately or use the existing fixture home - the item allows both.
- **Depends on:** U1, U2, U3, U4, U6, U8.

### U10 - OCR blanks for scanned flat forms (design call, audit only)

- **Files:** `features/documents/src/tools/pdf/view-commands.ts:75-89`, `features/documents/src/adapters/pdf/page-reader.ts`, `features/documents/src/core/pdf-page-reader.ts`.
- **Options for the owner:** (a) cluster OCR words into rows and derive blank anchors from wide gaps or underscore-like runs, then reuse U2 for labels (needs stable ids and confidence thresholds); (b) keep OCR read-only for labels and hand scanned forms to the owner through `pdf.start_signing` (`features/documents/src/tools/pdf/view-commands.ts:217-229`). Recommend (a) only if the owner accepts the confidence/review policy; otherwise (b) plus an explicit message.
- **No code until the owner decides.**

### U11 - Extend detect to every labelled row (depends on U2)

- **Files:** `packages/pdf/src/signing.ts:76-80`, `packages/pdf/src/adapters/signing-text.ts:36-41`, `features/documents/src/tools/pdf/signing-commands.ts:122-131`.
- **Approach:** let a suggestion's kind be any `PdfSigningKind` and propose a rect to the right of a classified label when no line exists, reusing the `suggest()` geometry and `avoidPrintedText`. The AI can then `pdf.add_fields` them and fill them in the same `pdf.fill_and_sign` approval.
- **Tests:** flat fixture with a label and no rule for Name/Email: detect proposes them; a combined fill call fills them.
- **Depends on:** U2.

## Acceptance mapping

| Acceptance | Covered by |
| --- | --- |
| Text/date/checkbox placements found from page text near labels | U1, U2, U3, U5 |
| All filled in the same single approval | already possible (`signing-batch-commands.ts:99-114`); U3 removes the manual classification step |
| Date defaults to today | already `signing-fields.ts:210`; U6 makes it consistent and documented |
| Never told to have the owner type a date by hand | U6 |
| Tests on a blank flat fixture (fake profile) | U9 |
| Every labelled blank gets a placement | U1, U2, U9 |
| Nothing on the signature line except the signature | U4, U9 |
| OCR-based label detection | U10 (design call, audit only) |

## Root cause

**Root:** `pdf.find_text` exposes blanks and text as unrelated rows and a placement accepts any kind on any blank, so the model is left to do geometry-based label matching (which the guidance forbids) and nothing enforces signature-line exclusivity. **Layer:** app (`features/documents` + `packages/pdf`).

## Not verified

- No tests were run: this checkout has no `node_modules`, and an audit makes no change to test.
- Whether the actual production PDFs (NDA, vendor set-up forms) draw their blanks as rules, underscores or boxes was not sampled beyond the generated fixtures in the repo. If a real form uses only table-cell borders, U5's box detection and U1's label matcher are the units that decide whether it works.
- The OCR quality on scanned forms was not measured; U10 is deliberately left to an owner decision.
