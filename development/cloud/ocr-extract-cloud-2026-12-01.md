# OCR and extraction handoff

Built on `cloud/ocr-extract` from `origin/main` at `9b63b76`. Browser interaction, OCR accuracy, live model output and the exported workbook contents await owner verification.

## Built

- **Library OCR** saves text and word locations against each source page in the Library database. It can update a selected page range while keeping previously recognized pages. Local OCR uses bundled English Tesseract data. The optional vision path uses the Codex or Claude engine and model selected in Chat through its existing image-attachment path. The owner chooses vision in the OCR dialog.
- **Typed extraction** proposes one row from printed labels or a table from aligned columns. The source preview highlights each recognized value. Accept, edit or reject every field before saving a new XLSX Sheet in the Library. Text, numbers, dates and booleans become typed cells, rejected values become blank cells, and wholly rejected rows are omitted.
- **Commands** use a visible `LIB:` reference. `file.ocr` runs local OCR and returns a bounded excerpt. Its optional `range` has inclusive `first` and `last` page numbers. `file.extract_fields` takes `schema.fields` and `file.extract_table` takes optional `schema.columns` and `schema.stopLabels`. The extraction commands use saved OCR and return the source Library route. `library_get` includes a bounded excerpt of saved OCR.
- **Templates** ship in the bundled **Scan Templates** agent plugin. Its receipt and invoice skills call the generic commands with editable schemas. The Library form also supports user-defined layouts such as a model and serial label.

A run accepts up to 24 consecutive pages and a file up to 64 MiB. A review accepts up to 16 fields or columns and 100 rows. A value longer than 500 characters requires an edit or rejection. Inferred columns use text. Enter a column schema for typed table output. Fields use a printed label or the first recognized line. Dates for review use YYYY-MM-DD. Irregular or wrapped tables and approximate vision coordinates need close review.

## Build verification

`npm run gates` passed, including lint, type checks and the production build. No automated test suites or browser checks ran.

## Owner browser-mode hand-check

Use a disposable profile, a two-page image-only PDF with distinctive text on each page, a JPEG or PNG with an EXIF rotation if available, a label photo, a receipt, and an invoice with printed table headings and a subtotal. Use non-sensitive samples for the vision check. To start the browser host on the machine where Chrome will run:

```sh
ocr_profile="$(mktemp -d)"
DIFM_USER_DATA_DIR="$ocr_profile" DIFM_DEV_PORT=5179 DIFM_DEV_OPEN=0 npm run dev
```

Open `http://localhost:5179/` in Chrome. Keep the same data directory for reload and restart checks.

### Library and OCR dialog

- [ ] In **Work → Library**, use **Import files** and open a scanned PDF and photo from their tiles. Check that the file details show **Scan & extract** for both. Open a CSV or text file and confirm the scan button is absent. Check the underlying file modal's **Close**.
- [ ] Open **Scan & extract**. Check the title and filename, **Close**, Escape, keyboard focus on open and focus return to the scan button. Confirm the original file details remain accessible when the scan dialog closes.
- [ ] In **OCR engine**, choose **Local OCR (English)**. For a PDF, leave **First page** and **Last page** blank and click **Run OCR**. Verify processing status, the saved-page count and the count of pages with text. Verify the photo has one page and no range fields.
- [ ] Set **First page** and **Last page** to 2. Click **Run OCR** and confirm page 1 stays saved. Try a blank endpoint, a reversed range, an out-of-bounds range and a range exceeding 24 pages. Check the errors and confirm the saved text survives.
- [ ] Click **View recognized pages**, select every **Source page**, and expand and collapse **Recognized text**. Verify distinct, correctly oriented page images and text. Try a blank scan and look for the no-text message. Click **Back to scan setup** and confirm the underlying file still opens.
- [ ] In Chat, select a configured Codex or Claude model that accepts images. Return to the scan dialog, select **Selected engine**, read the image-transmission notice and run OCR on a single sample page. Open the saved text after reload. Repeat with an unavailable or unsupported engine and check the disabled option or error. Confirm local OCR still works.

### Extraction setup and review

- [ ] In **Extraction**, choose **Fields (one row)**. Exercise **First page** and **Last page** in the extraction form. Set one **Name** to Model, **Type** to text, **Find value by** to **Printed label**, and enter comma-separated **Alternate labels**. Use **Add field** for Serial. Exercise **Remove field** on a spare field. Use **First line** for a title or merchant field and confirm the alternate labels input is hidden.
- [ ] Exercise every **Type** option using text with leading zeroes, an amount, an ISO date and a yes/no value. Try an empty or duplicate **Name** and too many alternate labels. Confirm **Prepare review** rejects invalid definitions and works after correction.
- [ ] Choose **Table (many rows)**. Leave **Infer text columns** unchecked and use **Name**, **Type**, **Alternate headers**, **Add column**, and **Remove column** to match the invoice. Enter comma-separated **Stop labels** matching its footer and click **Prepare review**. Confirm the rows stop before the footer. Then check **Infer text columns** and prepare another review from a clearly spaced table. Confirm the column fields are hidden and suggested columns are text.
- [ ] On a review, select more than one **Row** and change **Source page** manually. Click **Show source** on different fields, including a field from a later page. Confirm the selected page changes when needed and the highlight follows the value. Expand **Recognized text** and compare with the highlighted area. A field without a recognized value should still allow **Edit** and **Reject**.
- [ ] Click **Accept** on a valid value, **Edit** on another and change its **Edited value** input, then **Reject** a third. Change a decision twice and confirm the current choice is shown. Switch rows and verify decisions are retained while the review is open. Enter an invalid date or number and confirm **Save as Sheet** stays disabled until the value is corrected or rejected.
- [ ] Leave a field undecided, then try rejecting all fields. Confirm **Save as Sheet** stays disabled. Review every field, accept or edit at least one, and try an empty **Sheet name**. Enter a name with and without `.xlsx` across two reviews. Save and check the success message. Click **Open saved Sheet** and confirm typed values, column order, blank rejected cells and omission of wholly rejected rows.
- [ ] Click **Back to scan setup** from a review and reopen with **Open latest review**. Close the dialog, reload and reopen it. Confirm the latest proposals and OCR text persist. Unsaved accept, edit and reject choices are local to the open review. Once saved, the scan setup shows **Open saved Sheet**. Confirm the workbook also opens directly from Library.
- [ ] Open the same unsaved review in two tabs, save it in one, then attempt a second save in the other. Confirm that one Sheet is created. Prepare a replacement review in one tab and check that the stale tab cannot save it.

### Commands and bundled plugin

- [ ] With a supported chat engine, use **Share with assistant** and **Copy reference**, or attach the file in Chat. Ask the assistant to run `file.ocr`, then read the result with `library_get`. Confirm OCR reports page numbers and is visible in **Scan & extract**. Run **Stop sharing** for a standalone import and confirm the assistant loses access in another chat.
- [ ] Ask for `file.extract_fields` on a label with text fields for model and serial, and `file.extract_table` on a table using the printed headers. Follow the returned Library paths and click **Open latest review**. Check that the commands stage reviews for the owner.
- [ ] In **Agent Plugins**, open **Scan Templates**, enable it if needed, and inspect the `receipts` and `invoices` skills. In Chat, ask for a receipt expense row and invoice line items with their shared references. Check the proposed headers and review each result to a saved Sheet. Disable the plugin and check that the generic Library extraction form still works.
