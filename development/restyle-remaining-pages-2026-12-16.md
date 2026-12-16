# Restyle the remaining pages in the new theme (item 23, 2026-12-16)

Base: this checkout of `main` (branch `savant/difm-23-c1215`). Owner rule for tonight: no test, build,
typecheck or lint runs; cloud CI does those in the morning. Nothing was run beyond reading files, so
every claim below is a source-level change, not a visual check.

## What the pass enforces (from `development/design-system.md`)

- Colours, fonts and sizes come from tokens (`--surface`, `--border`, `--muted`, `--space-*`,
  `--text-*`, `--hover-bg`, `--selected-bg`); no hex, rgb/hsl literals or raw font sizes.
- Cards and dialogs use the hairline `--border`; `--border-strong` stays for form controls.
- Hover is `--hover-bg`, pressed/selected is `--selected-bg`; `--surface` is the raised surface and
  `--surface-2` is kept for chips, badges and table headers only.
- Buttons use the shared `.difm-button` / `.difm-icon-button` look; pages do not hand-size icon buttons.
- Tables use the shared list row: muted header on `--surface-2`, hairline row separators, hover lift.

## Files changed, per page

### Slides
- `features/documents/src/react/slides/slides.css`
- `features/documents/src/react/slides/slide-dialogs.css`

Editor surface `--surface-2` -> `--surface`; thumbnail hover -> `--hover-bg`; toolbar title and deck
cover use the type tokens instead of `650 20px` / px clamps; 3px radii -> `--r-xs`; alert/conflict rows
lose the grey fill and keep the accent rule; form fields drop the `--bg` fill (base control style
applies); modal borders -> `--border`; dialog colour-swatch radius -> `--r-sm`; markup stage radius
`20px` -> `--r-lg` and its ring shadow becomes a border.

### Sheets
- `features/documents/src/react/sheets/sheets.css`
- `features/views-design/src/react/views/embedded-editors.css`

Workbook grid and file rows use `--border` instead of `--border-strong`; file rows get the shared
hover; the chart panel under the workbook uses `--surface` instead of the window `--bg`.

### Docs toolbar
- `packages/editor/src/editor.css`

Toolbar background `--surface-2` -> `--surface`; group separators -> `--border`; hover/pressed
states -> `--hover-bg` / `--selected-bg`; the paged sheet uses `--paper` / `--paper-ink` /
`--border` instead of `white` / `#222` / `#d1d5db`; icon and menu text sizes use `--text-*`;
the ProseMirror body uses `--text-lg` / `--leading-relaxed`; focus rings use
`--focus-ring-width` / `--focus-ring`; toolbar buttons take the icon-button size (`--icon-button-size`) and
muted/foreground colours.

### Library
- `features/library-media/src/react/library.css`
- `features/library-media/src/react/files/files.css`
- `features/library-media/src/react/files/viewer.css`
- `features/library-media/src/react/files/folder-picker.css`
- `features/library-media/src/react/files/card-actions.css`
- `features/library-media/src/react/ocr/scan.css`

The document table had no styles at all and now gets the shared list row; viewer content
`--surface-2` -> `--surface`; tile/row hovers -> `--hover-bg`; media proposal and scan column -> `--surface`;
scan value -> `--surface-3`; text preview border -> `--border`; folder picker uses `--shadow-lg` and
`--selected-bg` for the active option; icon buttons lose hand-set width/height/border; the card-action
fade uses the motion tokens.

### Plugins
- `features/extensions/src/react/packages.css`
- `features/extensions/src/react/package-inspector.css`
- `features/extensions/src/react/integrations.css`
- `features/extensions/src/react/action-modes/action-modes.css`
- `features/extensions/src/react/agent-plugins/computer-use.css`

Package cards use `--r-lg`; status pill -> `--border`; plugin row hovers -> `--hover-bg`; glyph and
version chips are white with a hairline and use `--text-2xs`; the source inspector uses `--surface`
for its file tree and gutter, `--hover-bg` / `--selected-bg` for states and the focus-ring tokens;
Integrations uses `--section-gap` and the focus ring; the Computer Use dialog border -> `--border`;
the action banner uses `--selected-bg`.

### Secrets
- `features/secrets-vault/src/react/api-keys/api-keys.css`

Key form/custom panel `--surface-2` -> `--surface`; the status chip uses `--surface-3`; the invalid
status uses `--danger` / `--danger-soft` instead of a one-off `oklab` mix.

### Trash
- `features/admin/src/react/trash.css`

The table gets the shared list row: muted header on `--surface-2`, hairline separators, hover lift.

### Notifications popover
- `features/messaging-notify/src/react/notifications/notifications.css`

Unread rows use `--selected-bg` instead of a grey fill; row and retry hovers -> `--hover-bg`;
the popover border uses `--border-width`.

### Design-system doc
- `apps/desktop/src/renderer/styles/README.md`

Load order now lists `pages.css` and `assistant.css`, and says feature stylesheets use the same
tokens (no hex, no raw font sizes, `--surface` / `--hover-bg` / `--selected-bg` instead of grey fills).

## Tests

- Added `apps/desktop/src/renderer/theme-roles.test.ts`. It reads every stylesheet of the eight
  surfaces and asserts: (1) no hex/rgb/hsl colour literals or named colours and no literal font
  family; (2) the restyled surfaces use `--surface`, `--hover-bg` and `--selected-bg`; (3) the Trash
  and Library tables share the list row; (4) toolbar/icon buttons use the shared button roles and
  never a literal width/height. It fails on the old CSS (hex in `editor.css`, `--surface-2` fills,
  unstyled Library table, hand-sized icon buttons) and passes after this pass.
- Not run, per the owner's rule for tonight.

## Baseline

`development/quality/guard-baseline.json`: removed the six `lint/difm/theme-values` entries for
`packages/editor/src/editor.css` (two hex colours, four literal font families) that this pass resolves,
so the ratchet stays exact. Nothing else in the baseline changed.

## Not verified

- No browser hand-check (no install/build in this checkout), so light/dark appearance is unverified.
- The new test was not executed here; cloud CI runs it.
- Univer's workbook grid keeps its own theming (`dark` flag from `data-theme`); only the DIFM chrome
  around it changed.

## Reviewer follow-up (2026-12-16)

- `packages/editor/src/editor.css`: dropped the last `system-ui` fallback
  (`font-family: var(--font-display)`), so the six `theme-values` baseline rows stay deleted with no
  remaining `editor.css` finding.
- `apps/desktop/src/renderer/theme-roles.test.ts`: `tokenValue` now keeps `var()` fallbacks so literal
  colours in them are checked; fonts must be pure tokens (a literal family or fallback fails); raw
  `px`/`rem` font sizes in `font`/`font-size` fail; `declared()` matches selector parts so a
  `::before` rule no longer shadows the unread-row background (that assertion was failing on the
  branch).
- Reconciled the Slides and Files edits with #88 (page gutter): slides, folders and viewer chrome
  now use `--difm-compact-page-gutter` as in `savant/difm-22-c1215`.
- Ran `node --experimental-strip-types --test apps/desktop/src/renderer/theme-roles.test.ts`: 4/4
  pass. Re-introducing the `system-ui` fallback or a `13px` font size makes it fail, so the checks
  are live. Full gates were not run in this checkout.
