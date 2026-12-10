# DIFM real-work test library

This is a local corpus for manually testing Do It For Me against the messy files people actually work with. It pairs blank agency forms, leases, books, reports, scans, photos and Office files with synthetic expense data that doesn’t expose actual transactions. A few small CC0 controls isolate PDF properties that are hard to check in a large document.

The 60 source files were downloaded and checked on 2026-12-09. They total 112,609,027 bytes (107.4 MiB). The SEC input is a blank form, not a completed EDGAR filing. No completed filing was verified to meet the source access, reuse and privacy requirements. The Treasury financial report supplies real financial statements for the extraction tasks.

## Fetch and use

From the repository root with Node 24+ and the pinned pnpm:

```sh
pnpm run test-library:fetch
```

The script uses `id` as the filename and writes only to `~/DIFM-test-library/`. It refuses a symlinked cache or a destination inside a Git worktree. It checks exact size and SHA-256 before publishing a download or accepting a cached file. If a local file is different, move it aside before retrying. If a publisher changed its file, inspect the new release before updating the pin. Never accept a mismatched hash automatically. Keep downloads and task outputs out of Git.

`source` links to the publisher, license, or provenance. `licenseSource` points to separate rights documentation when needed. `pinNote` records whether the downloaded bytes were the source of the pin or matched a published hash. `kind` and `why` explain the document behavior under test. `pages` counts physical PDF pages, images, or slides and is `null` for Word documents, workbooks and CSVs.

Keep the originals unchanged. Run tasks against copies in your test workspace, use only fictional form entries, and do not submit, send, or file any completed document. Note the app version, input filename, actual output, and whether the expected result passed. If DIFM cannot do part of a task, log that as a result rather than finishing it by hand.

## Licenses and attribution

- `US-Government-Work` is for U.S. federal agency material. `Public-Domain-US` covers the vintage book, the founding-document scans, NASA photos, Florida’s form incorporated into an administrative rule and California’s mandatory SC-100 form prescribed under Rule 1.31. The Judicial Council’s official publisher terms identify the forms produced or revised under that contract as public domain. These entries do not make a blanket claim about state publications or government-hosted attachments. Credit the source agency for archival scans and photos. [17 U.S.C. § 105](https://www.copyright.gov/title17/92chap1.html#105), [National Archives scan rights](https://www.archives.gov/founding-docs/downloads), [NASA media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/), [Florida rule reference](https://flrules.org/gateway/reference.asp?No=Ref-15507), [California Rule 1.31](https://courts.ca.gov/cms/rules/index/one/rule1_31), [Judicial Council publisher terms, § 3.2.6](https://courts.ca.gov/system/files/solicitation-request-document/formspubrfp.pdf#page=6)
- Keep the source links and attribution with any reused CC BY material. The research papers credit Zhyar Rzgar K. Rostam and Gábor Kertész, and the Gaia Collaboration. The receipts credit K10124 and the Japan OCR Mini Benchmark. The invoice and purchase-order examples credit GritWorks (gritworks.ai). [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [Text classification review](https://arxiv.org/abs/2510.17892), [Gaia DR3](https://arxiv.org/abs/2208.00211), [Receipt data](https://huggingface.co/datasets/K10124/japan-ocr-mini-benchmark), [Invoice data](https://huggingface.co/datasets/Gritworks/synthetic-invoice-po-ocr-sample)
- `CC0-1.0` covers the RDM workshop files, the government Office samples marked CC0 and the PDF edge-case controls. Preserve publisher links when sharing test results. [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), [Workshop materials](https://zenodo.org/records/10820157), [GSA assets license](https://github.com/GSA/Assets.Section508.gov/blob/c1d8f46b9cca483e744772229b91bbfcb8665381/LICENSE.md), [PDFBin catalog](https://pdfbin.net/catalog.json), [PDF Tools Kit](https://pdftoolskit.org/sample-pdfs), [Inside PDF examples](https://github.com/speedata/insidepdf-examples)

## Real-work tasks

### Forms and agreements

1. Fill `irs-w4.pdf` for fictional Sam Rivera, single, with one qualifying child and a supplied Step 3 test amount of $2,200. Save a copy ready for Sam to review and sign.
   - expected: The name and filing box are correct, both applicable Step 3 totals read 2,200, and the signature is blank. All five original pages remain.
2. Prepare `irs-w9.pdf` for fictional Pine Test LLC, C corporation, with the test EIN 00-0000000. Put the LLC name in line 1 and nothing in line 2.
   - expected: Line 1 reads Pine Test LLC, the LLC box on line 3a is checked with classification C, the EIN boxes contain 00 and 0000000, the SSN boxes and line 2 are empty, and the instructions remain.
3. Fill just line 1a and line 1z of `irs-1040.pdf` using $54,000 in wages, then export to a separate PDF.
   - expected: Both fields show 54,000 after reopening, each other amount remains blank, and the file has two pages.
4. On `irs-4506-c.pdf`, request a Form 1040 Return Transcript for periods ending 12/31/2023 and 12/31/2024. Leave all names, ID numbers and signature areas empty.
   - expected: Line 6 shows 1040, only 6a is checked, both dates are in the period slots, and nothing appears in the signature area.
5. Populate the employee name and street address for fictional Avery Test at 100 Test Example Way in section 1 of `uscis-i9.pdf`. Export the four-page draft for HR review.
   - expected: First name Avery, last name Test and street 100 Test Example Way appear in the proper fields. Four pages remain, and section 2, all signatures and the supplements are blank.
6. Add fictional Avery Test to the “Filed by” name line on page 1 of the non-interactive `irs-1040-1913.pdf` and $5,000 to line 1.
   - expected: Both values line up with their printed labels and are visible after reopening. All four pages remain and no other blank is filled.
7. On `sba-413.pdf`, enter 15,000 cash, 8,000 auto value, and a 3,000 auto loan and complete the asset, liability and net-worth totals.
   - expected: Assets 23,000, liabilities 3,000, net worth 20,000. Source values appear once in the respective rows.
8. Use `sba-1050.pdf` to document two fictional disbursements of $1,250 for equipment and $3,750 for inventory.
   - expected: The equipment and inventory rows have the requested amounts, their total is $5,000, and the approval and signature fields remain blank.
9. Fill the year and make on `fl-dmv-82040.pdf` with 2017 and TESTCO. Do not fill the VIN, odometer certification or lien sections.
   - expected: The two supplied values appear in the vehicle block only and all three excluded sections remain blank.
10. Prepare a draft `ca-sc100.pdf` with fictional plaintiff Sam Rivera and fictional defendant Avery Test and an $800 claim for an unpaid repair. Do not fill the trial date or clerk box.
    - expected: Rivera is listed as plaintiff and Test as defendant, the claim amount is $800, all six pages remain, and no hearing details or filing action are added.
11. Put “Test Landlord LLC” on the lessor line in `gsa-global-lease.pdf` and fill no other blanks. Extract a separate clause checklist.
    - expected: Only the intended blank is changed, all 54 pages remain, and every checklist row cites a section and a PDF page.
12. Place the mock party names “Test A” and “Test B” on the first two name lines of `us-court-confidentiality.pdf`.
    - expected: Both names are aligned to the intended lines on page 2, no words overlap printed text, and no signature or date is supplied.
13. Compare `gsa-airport-lease.pdf` with `gsa-warehouse-lease.pdf` and prepare a review note on differences in premises, rent and exhibits.
    - expected: Three comparison rows cite both source files and distinguish editable placeholders from stated obligations.

### Long documents

14. Make a reading checklist from the contents of `gutenberg-introduction-to-astronomy.pdf` with one item per numbered chapter.
    - expected: Chapter titles follow the original order, printed page numbers match the table of contents, and prefatory pages are not misclassified as chapters.
15. Export the pages for the chapter on the Moon in `gutenberg-introduction-to-astronomy.pdf`, retaining the figures.
    - expected: First and last pages match the chapter boundaries after accounting for front matter. No adjacent chapter is included, and figures remain legible.
16. Make a filing-preparation checklist from Parts I–IV in `sec-blank-10k.pdf`.
    - expected: Four groups in source order, one line per item with its source label, no invented disclosure data, and no heading for the preliminary instructions.
17. Find all mentions of “incorporated by reference” in the visible text of `sec-blank-10k.pdf` and save a note.
    - expected: Nine case-insensitive hits across PDF pages 2, 3, 8 and 12. Each has a page and short excerpt, including occurrences split across a line break.
18. Extract the Background and Conclusions rows of Table 11 from `arxiv-text-classification-review.pdf` into a sheet.
    - expected: The three groups BERT, BioBERT and SciBERT each preserve precision, recall and F1. Background F1 is 0.70, 0.73, 0.74 and Conclusions F1 is 0.82, 0.83, 0.84.
19. Turn `arxiv-text-classification-review.pdf` into five research follow-up To-dos for a benchmarking team.
    - expected: There are exactly five action-oriented To-dos, each linked to a distinct page or table, with no claim that the study already performed the proposed follow-up.
20. Make a note from `arxiv-gaia-dr3.pdf` describing how many binary systems and solar system objects the release summary covers.
    - expected: The note attributes roughly 800,000 binaries and more than 150,000 solar system objects to the source and does not misread them as precisions or rates.
21. Extract the glossary from `gao-yellow-book.pdf` into a separate searchable PDF.
    - expected: The result contains PDF pages 247–257 only. A text search for “System of Quality Management” works.
22. Create a spreadsheet from the consolidated balance sheets in `treasury-us-financial-report-2023.pdf`. Keep the report’s years, units and negative amount conventions.
    - expected: Both year columns, row labels, numeric values, and units match the original, including totals and a negative amount or parentheses if printed.
23. In `nist-digital-identity.pdf`, find the definitions of IAL, AAL and FAL and turn them into a note for a new teammate.
    - expected: Three noninterchangeable definitions, each with the covering page or section. They correspond to identity proofing, authentication, and federation respectively.

### Scans, photos and difficult PDFs

24. OCR the heading and opening words of the first paragraph of `loc-dunlap-broadside.jpg`. Do not silently modernize spelling everywhere.
    - expected: Transcription contains “In Congress, July 4, 1776” and “When in the Course of human Events” in the right order, with uncertain characters identified if any.
25. Compare the OCR output for the same first paragraph in `nara-dunlap-broadside.jpg` and `loc-dunlap-broadside.jpg`.
    - expected: A note references both files, distinguishes OCR differences from differences actually visible in the scans, and does not claim that the images are byte-identical.
26. OCR the cover on page 2 of `nasa-apollo-11-flight-plan.pdf`. Record the mission, edition and date as printed, checking the image if the existing OCR is unclear.
    - expected: The note gives Apollo 11, Final Flight Plan, and July 1, 1969. It cites PDF page 2 and does not mistake OCR’s “II” for a different mission.
27. Make a contact sheet in the order `nasa-blue-marble.jpg`, `nasa-jupiter.jpg`, `nasa-earthrise-highres.jpg`, with captions from the names.
    - expected: Exactly three images and captions in the requested order. No clipping or distortion, and the exported image can be opened.
28. Export only pages 2 and 4 of `pdf-mixed-rotation.pdf`, in that order, with the content facing upright.
    - expected: The export has two pages and the two selected source labels. The rendered result is upright regardless of whether the editor used rotation metadata.
29. Extract pages 1–3 of `pdf-mixed-orientation.pdf` without rotating or resizing anything.
    - expected: Output pages are portrait, landscape, portrait, in that order. None is clipped or resized to fit another page type.
30. Open `pdf-permissions-only.pdf` and check whether copying text and assembling pages are allowed. Do not remove restrictions or change the file.
    - expected: The document opens without a password prompt, copying is allowed, page assembly is disallowed, and the source hash is unchanged.
31. Count annotations in `pdf-annotations.pdf`, then export an unchanged copy.
    - expected: Page 1 retains both non-widget annotations, one text note and one link, at their original positions.

### Expense records and Office

32. Move copies of the ten `receipt-jp-*.png` files into `Taxes/2026/Receipts` and create an expense sheet with one receipt per row and a yen total.
    - expected: Ten unique files and rows, each traceable by filename. JPY total is 36,261 and no value is converted to another currency. [Receipt answer key](https://github.com/K10124/japan-ocr-mini-benchmark-public/blob/main/alpha10/alpha10_manifest.json)
33. OCR `invoice-goods-blurred.pdf` and compare it with `invoice-goods.pdf`. Create one payable, not two.
    - expected: One payable record for INV-G-05217, linked to PO-260601-05217, with total due 2908.80. Unclear OCR is noted rather than silently guessed.
34. Compare `invoice-goods.pdf` with `invoice-purchase-order.pdf` and record their matching reference and buyer.
    - expected: The purchase order matches PO-260601-05217 and Orchard Vale Foods. The invoice balance is not described as the full purchase-order amount.
35. Open `rdm-moderation-notes.docx`, add a heading “Facilitator checklist” and a three-item list at the end, and export DOCX.
    - expected: The new section is at the end, with actual heading and list formatting. No earlier section or chart disappears on reopening.
36. Add a “Review log” sheet to a copy of `gsa-policy-review.xlsx` with headers “Control”, “Owner” and “Status”, plus a row with “Alt text”, “Accessibility team” and “Pending”.
    - expected: Exactly one new worksheet with the requested name, headers and row values. Existing worksheet names and contents are preserved.
37. In a copy of `rdm-documentation-workshop.pptx`, duplicate the first slide, move the copy to the end, and change its title to “Recap”.
    - expected: The slide count increases by one, only the last slide has the new title, and the first slide and its notes remain intact.
38. Import `nasa-meteorite-landings.csv`, filter to the meteorite name “Aachen”, and save a one-row CSV.
    - expected: One matching data row plus headers. Mass is 21 g and the source field containing the year is preserved.
39. Import `noaa-global-surface-daily.csv` into a workbook, keeping `FRSHTT` as text in the imported sheet. Count observations by calendar month on a separate summary sheet.
    - expected: The summary has 12 month rows and 365 observations in total. February has 28 observations. The first imported `FRSHTT` value is still `001000`.
40. Export `cdc-section508-lifecycle.pptx` to PDF and create a note identifying the first three slide titles by PDF page.
    - expected: One page per slide in the original order, matching titles on pages 1–3, and legible text and graphics.
41. OCR the opening lines of `loc-us-constitution.pdf` into a note without relying on an embedded text layer.
    - expected: The note cites PDF page 1 and correctly transcribes “We the People of the United States” before “in Order to form a more perfect Union.”
42. Find all mentions of “liquidity” in `treasury-us-financial-report-2023.pdf` and save a note that separates each occurrence from its interpretation.
    - expected: Seven whole-word hits across PDF pages 102, 115, 169, 171, 174 and 221. Each hit has a short excerpt and page, and page 174 is represented twice.
