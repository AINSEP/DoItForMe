# Folders layout — 2026-12-06

- Folders, Media, Library and the single Viewer open with an icon rail. The localized pin keeps navigation open on those pages and saves independently of the normal sidebar state.
- The root and all-folder search use one list. Inside a folder, the tree stops at the selected folder and the breadcrumb leads the list of its immediate subfolders and items. The 288 px default tree has a pointer and keyboard splitter and stacks above the list when space is tight. Names retain full hover titles. The list still uses virtualized, single-line rows.
- The UI and assistant share `settings.set` for `sidebarCollapsed`, `sidebarFilesPinned` and `folderTreeWidth`. `get_page_context` reports effective navigation, the folder location, and preferred versus visible tree width. The route/IPC parity manifest maps these controls.

## Verification

- `npm ci` passed. The first gates attempts on the clean checkout found missing workspace build outputs in parity, so I built `@difm/sortable-nav` and ran the desktop `pretypecheck` workspace build step before rerunning gates.
- `npm run gates` passed. Parity classified 587 routes and IPC actions with zero errors. Localization, lint, TypeScript, the desktop build and the playbook fixture check passed.
- No evals, journeys, automated test suites or browser hand-checks ran. No test browsers were downloaded.
