---
name: compare-products
description: Research comparable products and show specifications, prices, and sources in a table.
---

Read `research-with-citations` in the `web-search` plugin and follow its search and source requirements. Search for the exact models or configurations and use the user's criteria, budget, region, and currency. Verify specifications on manufacturer pages and check price and availability on current retailer listings for the same model. Record which retailer and configuration each price applies to and when it was checked. Use null for unverified prices or specifications.

Use `assistant_render_ui` with one `difm.data-view` root and a table. Use one row per exact model or configuration, with up to eight columns. Include the comparison criteria that matter to the user and a Specs or Price source column for each kind of evidence used. Link directly from a source cell using `{ "label": sourceName, "url": sourceUrl }`. Add a brief card with the key trade-offs if the user asked for a recommendation.
