# Consistent page padding · December 16, 2026

Item 22 of the Savant overnight fix list. Branch `savant/difm-22-c1215`, base `eef05dae` (origin/main `3a4dff52`).

## Problem

The host owns one page gutter: `.difm-page-content` pads with `--difm-compact-page-gutter`
(`--jini-space-4`) in `apps/desktop/src/renderer/styles.css`. Feature sheets then re-declared
padding of their own:

- The Slides editor kept the host inline gutter and its toolbar, stage, filmstrip, properties
  pane and error row added another inset, so its content sat at twice the gutter while every
  other page sat at one.
- The Folders/Files workspace and the file viewer are full-bleed (they zero the host padding for
  full-height scrolling), but parts of their chrome used `--space-4` instead of the host gutter
  variable, so they only matched the page edge at the default density.

## Changed

All changes are in feature CSS; `apps/desktop/src/renderer/styles.css` and `styles/base.css` were
not touched.

- `features/documents/src/react/slides/slides.css`
  - The slides-editor page override is now `padding: 0`, the same full-bleed value as the Office
    editor and the Files workspace, instead of inline-only padding.
  - Toolbar, stage, filmstrip, properties and error-row padding now read
    `var(--difm-compact-page-gutter, var(--space-4))`, so the chrome supplies exactly one gutter.
- `features/library-media/src/react/files/files.css`
  - Folders drop/list margin, status row and notice now use the host gutter variable.
- `features/library-media/src/react/files/viewer.css`
  - Viewer heading and notice now use the host gutter variable.

Pages affected: Slides editor; Folders/Files list; the file viewer heading and notice. Inner card
padding was not changed.

## Test

`apps/desktop/src/renderer/page-layout.test.ts` gains
"keeps one page gutter: pages add no padding and full-bleed workspaces re-apply the same gutter":

- `.difm-page-content` still pads with `var(--difm-compact-page-gutter)`.
- Standard page roots (`.difm-page`, `.difm-office-list`, `.difm-deck-list`, `.difm-pdfs-list`,
  `.difm-calendar`, `.difm-trash`) declare no padding of their own.
- Every `.difm-page-content` override in the collected feature CSS declares only `0` (or a custom
  property), never a different inset.
- The Slides toolbar and filmstrip end their padding with the host gutter token.

It fails on the old Slides rule (`padding-inline: var(--difm-compact-page-gutter, var(--space-4))`).

## Not run

Per the owner's rule for tonight, no tests, builds, type checks or linters were run. The test above
is written for cloud CI. A browser hand-check was not possible in this checkout.

Root: Page padding was re-declared per feature instead of coming from the one host gutter token,
so full-height workspaces stacked their own inset on top of or beside the host's.
