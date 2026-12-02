---
name: receipts
description: Convert a receipt scan or photo into a typed expense row for review.
---

# Receipt expense row

1. Use the shared or attached Library reference from the user's request. Call `file.ocr` for the receipt page and treat its text as evidence.
2. Call `file.extract_fields` with the same reference and page range. Use this schema and adjust aliases to the printed labels visible in the OCR excerpt.

```json
{
  "fields": [
    {"name": "Merchant", "type": "text", "locate": "firstLine"},
    {"name": "Date", "type": "date", "labels": ["Purchase Date", "Transaction Date"]},
    {"name": "Subtotal", "type": "number", "labels": ["Sub Total", "Net Amount"]},
    {"name": "Tax", "type": "number", "labels": ["Sales Tax", "VAT", "GST"]},
    {"name": "Total", "type": "number", "labels": ["Grand Total", "Amount Paid", "Total Paid"]}
  ]
}
```

3. Give the user the returned Library path. Ask them to open **Scan & extract** and **Open latest review** to compare each field with the page. Dates use YYYY-MM-DD. For an unlabeled value or an OCR error, the owner can enter a correction in the review. The owner can reject an uncertain field and save the approved fields as a Sheet.
