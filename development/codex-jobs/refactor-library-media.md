# R2 — Library, files and media

- Depends on Waves 0–1. Preferred Wave 2 pilot for the shared entry, binder and debt-rename process.
- Own `main/{library,library-wiring.ts,ocr}`, `renderer/pages/library`, and this job's integrations with existing `features/files`.
- Keep `packages/library` and `features/files` separate bounded surfaces. Files owns file-browser/viewer state. Library owns asset/media operations.
- Split the Sheets/PDF adapter assembly out of `main/library-wiring.ts` first. Use injected OCR/media adapters and the existing sharp boundary for Design.
- Bind Files/Library to Tasks/Notes/Chat/Docs/Views through narrow read/reference or attachment ports. Do not import sibling implementations.
- Split library-to-notes query dependencies and preserve stable routes, aliases, file references, format limits and media navigation.
- Preserve permissions, blob/path grants, deletion/trash behavior, Vite asset URLs, and the rows/viewer behavior on big lists.
- Move owned tools/renderer/catalog and add memory doubles for relevant ports. Keep existing media packaging resources reachable.
- Done when library/file viewer actions and context resolve through the same command and grant paths, with no new unowned edges.
- Mac verification is source and asset-path review plus only `node --check` where applicable. Cloud/owner checks cover read, asset attach, annotate, OCR and trash/restore.
- Report installed package/asset assumptions and any public seam other jobs must retain. Do not push.
