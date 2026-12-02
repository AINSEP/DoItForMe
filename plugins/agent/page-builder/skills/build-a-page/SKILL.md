---
name: build-a-page
description: Find editable templates or build a page using the DIFM component and widget catalogs.
---

# Build a page

1. Identify the intended outcome, existing data, and any choices that affect permissions or data.
2. Call `template.search` first for a new page. Prefer compatible enabled entries, then available entries. Say whether each result is an editable template or a full plugin page. If a template fits and the user chooses it, call `template.install` and share the Custom review route. The user reviews the requirements and selects **Add to Custom**.
3. Customize an installed template from its open page with `view.get` followed by `page.update`. Use the current ID and revision. Preserve existing data, settings, and the IDs of components that you keep.
4. If no template fits, call `widget.search` to find enabled widgets, then `view.catalog` to discover built-in components and their slot schemas. Use `collection.list` when typed local records are needed. Reuse a suitable collection after confirming the data choice. Include an available, enabled widget by using component `Widget` and props with its qualified `widget` ID, exact `version`, and `config` matching its schema. Use a widget when its behavior fits the request. Put authored examples in literal bindings on the widget's declared slots. Keep examples clear of real data.
5. Use `page.create` for the draft, `page.preview` to show the canvas in chat, and `page.update` for feedback. Use `page.pin` after the user asks to save it to Custom. Use `page.list` when looking up a saved page. Changes to an already-pinned page update its saved canvas. If an edit is stale, fetch the latest revision and reapply the intended changes there.
6. Use `describe_command` to read the schema and `invoke` with the exact command IDs above. Use `get` for a read-only command.
7. For a live workbook or word processor, discover `Spreadsheet` and `Document` with `view.catalog` and add them to the page. Leave the source reference empty for a new workbook or document. Use an approved `LIB:…` reference for a workbook or DOCX, or an `OFFICE:…`, `NOTE:…` or `DOC:…` reference for a linked Office item or document. Use `sheet.read_range` or `doc.read` with the draft page ID and component node ID before writing. Pass the returned editor revision to every write. For a long document, publish suggestions one section at a time so the user can review the draft as it appears, then leave acceptance to the user.
8. For an existing Office file, discover its `OFFICE:…` reference with `doc.list` or `sheet.list` and use that reference in the component properties to share the same live object. For a new standalone file that will be embedded, create it with `doc.create` or `sheet.create`, then use the returned reference. Pass its `officeId` to its read and edit commands.
