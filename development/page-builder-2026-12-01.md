# Page Builder step 1

Built on `local/page-builder` using Views v1. Custom pages use the existing View canvas, revision checks, bindings, and action handling. The migration keeps saved View IDs, pins, and content history in `app.db`. Custom → Manage pages contains saved pages, the template catalog, and Trash. Pins, names, duplicates, sidebar order, trash, and restore are workspace-local.

## Contributions

- The version 1 descriptor lives at `extensions.difm.ui` in a plugin manifest. The catalog normalizes contributions from bundled plugins, installed agent plugins, and installed regular plugins. Search reads metadata. Templates copy a verified View draft into the local Page store and pin it as one database operation. The local copy records the version, package digest, resource mapping, and exact template base.
- **Workspace Starter** ships the **Project Tracker** template, a reusable **Status Board** React widget, and a full-page registration stub. The widget's packaged script has an artifact digest and opens in an opaque-origin iframe with a restrictive Content Security Policy. Its channel accepts declared props, projected binding slots, and typed events. The local command exposed by the example changes page parameters after a revision and mount check. Disabling the plugin leaves the widget slot available for repair in the page editor.
- A template upgrade compares the saved base, the local draft, and the incoming draft by stable node and binding keys. A preview reports conflicts. Applying an update can keep local edits at conflicts, and Undo restores the previous content and template base. A layout that fails validation stays pending for manual repair.
- The **Page Builder** agent plugin provides the discovery-first skill and tool search terms. The existing desktop tool registry exposes `page.create`, `page.update`, `page.preview`, `page.pin`, `page.list`, `template.search`, `template.install`, and `widget.search`. The install tool prepares a review in Custom. The user's **Add to Custom** action applies it.
- Collection proposals display their fields in install review. Applying a schema proposal requires a Records provider. The bundled template uses local View data. Executable contributions in this slice are bundled sandbox widgets. The plugin-page stub projects through the dynamic panel registry, and the contract declares reviewed renderer keys, artifact digests, permissions, and typed command clients for the later native runtime.

## Verification

The Views v1 merge fast-forwarded this branch to `432738c` before the Page Builder commit. The final gate passed via `npm_config_ignore_scripts=true npm run gates` after workspace prerequisites had already built. This ran desktop lint, typechecking, and the production build. Verification used those npm checks and the browser walkthrough.

Hand-check ran in visible Chrome against `npm run dev` on port 5183 with a disposable application profile.

| Check | Result |
| --- | --- |
| Browse and install Project Tracker | The catalog preview described the template and its widget. Add to Custom installed the template, enabled its bundled package, and opened the pinned page. [Review](page-builder-2026-12-01/01-template-review.png) · [Installed page](page-builder-2026-12-01/02-installed-template.png) |
| Tailor the installed template | Claude Code renamed it **Community Garden Tracker** and updated the intro on the same pinned page. The board and editable log stayed in place. [Tailored page](page-builder-2026-12-01/03-tailored-template.png) |
| Compose, preview, and pin | Claude Code searched the catalog, found no matching template, and composed **Community Workshop Ideas** with the installed Status Board and three sample cards. Both pages were pinned to Custom. [Chat preview](page-builder-2026-12-01/04-composed-chat-preview.png) |
| Reload and reopen | Both Custom entries remained after reloading Chrome. The composed page reopened on its pinned route and the tailored tracker reopened with its edited intro. [After reload](page-builder-2026-12-01/05-pinned-pages-after-reload.png) |
| Widget admission and repair | The frame had an opaque origin and allowed scripts. Selecting a card persisted its title as a page parameter. Disabling Workspace Starter removed the frame and its stub panel while preserving the saved page. Re-enabling restored both. [Repair state](page-builder-2026-12-01/07-widget-repair.png) |
| Full-page seam | The enabled package registered the stub under `#/plugin/workspace-starter/workspace`. |
| Custom management | Duplicated a disposable page, renamed and pinned the copy, moved it up, then verified Trash, Undo trash, and Restore. |
| Template upgrade | Uploaded two versions of a disposable agent plugin. The review flagged a locally edited title. Apply kept that title and picked up the independent upstream edit. Undo restored the previous template version and content. [Upgrade review](page-builder-2026-12-01/06-template-upgrade-conflict.png) |

The Codex turn was stopped after it remained pending. The first composition attempt in Claude Code encountered a tool-bridge startup failure. Claude Code completed the composition in a fresh chat after the build finished.

The browser host and remaining Chrome helpers were stopped by PID. The browser application port and Chrome debugging listener were clear afterward.
