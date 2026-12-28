# Editing views without JSON

## What was measured

Saved views already move, remove and re-parent blocks in Edit canvas, and set layout and data with controls. New tests do that against a real saved-view store, reopen the page and compare. The assistant does the same edits with `page.update`.

Two faults showed up and are fixed:

- A field bound to a page setting read `Uses data: view.params`, so a person could not tell which setting it used. It now reads `Uses data: Page setting: <name>`. Root: the binding port returned the source command and no label. Layer: app.
- A date, a collection reference, a worded statistic, a form field default, and the arguments of link and simulation actions were JSON boxes. They are now fields, through the form's `schemaFor`. Saving rules are unchanged. Root: the saved rules allow several types or a free map, and the app gave the form no narrower shape. Layer: app.

## Still needs JSON

Checked against `@jini-ai/canvas` 0.7.60, the version the repo uses.

- JINI GAP: `@jini-ai/canvas/views` does not export the move, remove and parent controls on their own, and `CanvasEditor` edits only the A2UI page document. The New view dialog therefore cannot offer them; a person creates the view and then uses Edit canvas.
- JINI GAP: `CanvasNodeSettings` needs a Zod v3 catalog and `{ path }` bindings inside props. DIFM views use a Zod v4 catalog and separate binding records.
- JINI GAP: the data picker cannot edit a binding's refresh policy, selector or source arguments.
- JINI GAP: the schema form draws lists of lists (table rows) and free maps (action arguments for setting page parameters and creating records, widget events) as JSON boxes.
- JINI GAP: the schema form has no control for a value that can be either text or a number, so a numeric statistic keeps its box.
- JINI GAP: `@jini-ai/canvas/views` ships no stylesheet.

An embedded widget's resource, and the settings of a widget with no published schema, are also still JSON boxes.
