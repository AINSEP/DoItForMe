# PDF Viewer layout and back navigation

Checked `origin/main` at `8c075948`. It already had a full-width bottom sheet and horizontal PDF scrolling at 125% and 150%. Opening the sheet still reduced the document viewport height. The PDFs viewer requested a PDFs-list fallback on direct entry, and the Folders workspace removed the header arrow after its earlier Folders-only behavior.

Both headers now use the existing `files.back` history path, with Folders as the fallback. The PDF tools reuse the existing Jini-styled viewer controls, tabs, and persisted height in a compact overlay anchored above the bottom toolbar. The document viewport keeps its dimensions, including access to its horizontal scrollbar. Extra scroll room lets users move page content clear of the open overlay.

## Verification

| Focused renderer checks | Passed | Failed |
| --- | ---: | ---: |
| Baseline with both new regressions | 2 | 2 |
| Patched | 4 | 0 |

The existing ViewerSheet interaction test also passed. It covers keyboard and pointer resizing, tab selection, Escape, and focus restoration.

Full Cloud `pnpm run gates` and `pnpm run check:quick` passed. The browser check verified the three tools tabs, Escape, preservation of the document viewport, the right page gutter at both zoom levels, return to the PDFs list through history, and the Folders fallback on direct entry.

| Zoom | Main layout reproduced in the browser | Overlay |
| --- | --- | --- |
| 125% | [Before](handchecks/pdf-viewer-ui-1219/before-125.png) | [After](handchecks/pdf-viewer-ui-1219/after-125.png) |
| 150% | [Before](handchecks/pdf-viewer-ui-1219/before-150.png) | [After](handchecks/pdf-viewer-ui-1219/after-150.png) |

The captures use a synthetic PDF at the rightmost horizontal scroll position. The before captures use the same renderer and fixture with the overlay mode disabled to reproduce the in-flow sheet on main. Cloud blocked the Playwright browser download, so the browser checks used the installed Linux Chromium through the project's Chromium override.
