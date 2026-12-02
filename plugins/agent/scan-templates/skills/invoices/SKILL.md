---
name: invoices
description: Prepare typed line items from a scanned invoice for field review.
---

# Invoice line items

1. Use the shared or attached Library reference from the user's request. Run `file.ocr` on the invoice pages that contain line items. Use a page range when tables occupy a subset of the file.
2. Call `file.extract_table` with the same reference and range. Match the schema to the actual printed headings. This pattern covers an invoice with four columns. Add or remove columns to fit the printed table.

```json
{
  "columns": [
    {"name": "Description", "type": "text", "labels": ["Item", "Product", "Service"]},
    {"name": "Quantity", "type": "number", "labels": ["Qty", "Units"]},
    {"name": "Unit price", "type": "number", "labels": ["Rate", "Unit Cost", "Price"]},
    {"name": "Amount", "type": "number", "labels": ["Line Total", "Extended Price"]}
  ],
  "stopLabels": ["Subtotal", "Sales Tax", "VAT", "Grand Total", "Amount Due"]
}
```

3. Give the user the returned Library path and tell them to open **Scan & extract** and **Open latest review**. The owner checks each row against the highlighted page, approves or edits values, and saves a Sheet. Leave footer totals, ambiguous line wraps, and uncertain values for the owner to review.
