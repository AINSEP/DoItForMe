# Tool coverage paydown, Group a (2026-12-08)

Scope: Files, Library, Trash, Media and Collections on `codex/rf-cov-a`. The branch started at `1819cb6b12562108dfaf23849065c5d018b97be0`. The guard base was `910aa887ae81cd8b714d7655a9b59b2159320f5e`.

Seven behavior flows invoke the live MCP/registry. They check returned reads, persisted state and renderer navigation, with decoy records for targeted operations. The test answers real approval cards via the renderer bridge and checks data before and after confirmation. The runner collects each behavior file's evidence separately and publishes the combined manifest.

## Covered tools

- Collections: `collection.list`, `collection.query`, `collection.write`
- Files and folders: `files.back`, `files.delete`, `files.download`, `files.duplicate`, `files.folder.color`, `files.folder.create`, `files.folder.delete`, `files.folder.move`, `files.folder.rename`, `files.get`, `files.import`, `files.item.add`, `files.item.remove`, `files.label.add`, `files.label.remove`, `files.list`, `files.locate`, `files.move`, `files.open`, `files.organize`, `files.read`, `files.rename`, `files.search`, `files.share`, `files.tags`, `files.view`
- Library: `library.delete`, `library.get`, `library.import`, `library.link`, `library.linkTask`, `library.links`, `library.search`, `library.tags`, `library.transcribe`, `library.transcriptionProviders`, `library.unlink`
- Media: `media.convert`, `media.crop`, `media.read`, `media.rename`, `media.resize`, `media.rotate`, `media.tag`, `media.undo`
- Trash and linked documents: `document.delete`, `trash.audit`, `trash.empty`, `trash.list`, `trash.purge`, `trash.restore`, `trash.retention`, `trash.setRetention`

## Bugs found and fixed

- `features/library-media/src/tools/files.ts:34` — AI folder creation discarded the requested color. The new folder now persists it on the last path segment without recoloring existing folders.
- `features/library-media/src/tools/files.ts:172` — Reading a file other than the active Viewer item produced a support incident for an expected refusal. It now returns a classified input refusal instead.
- `apps/desktop/src/main/composition/bridges/library-transcription.ts:56` — An installed provider with no credential produced a support incident. It now refuses with `DIFM_HUMAN_REQUIRED` before any upload.

## Boundaries and exceptions

- `files.download` checks the approval card for the selected file and the browser host's canceled-save result. The native destination picker is outside this headless fixture.
- `library.transcribe` checks the real, installed provider and its missing-credential refusal. No vendor account or network upload is used.
- Remaining Group a exceptions: none. Removed tools: none. Only the 56 earned allowlist lines were deleted.

## Verification

- `DIFM_GUARD_BASE=910aa887 pnpm run tool-coverage` passed before and after. The Group a count went from **56 → 0** and repository-wide exceptions from **409 → 353**.

  ```text
  Before: Catalog 577 (427 executable) | covered 18 | unavailable 150 | grandfathered 409 | failures 0
  After:  Catalog 577 (427 executable) | covered 74 | unavailable 150 | grandfathered 353 | failures 0
  ```

  All 16 final behavior and gate checks passed. The existing Chrome shared-tab demo capability gap was unchanged.
- `DIFM_GUARD_BASE=910aa887 pnpm run gates` passed, including parity, typechecks, desktop and web builds, feature conformance, guard ratchets and the playbook fixture check.
- `pnpm run guards:fixtures` passed. No demo cases, evals, journeys, or headed runs were launched.
