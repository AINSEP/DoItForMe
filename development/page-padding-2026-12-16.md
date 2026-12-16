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

Most changes are in feature CSS. After review, `apps/desktop/src/renderer/styles.css` also changed:
its viewer margin now applies only to the embedded Office editor.

- `features/documents/src/react/slides/slides.css`
  - The slides-editor page override is now `padding: 0`, the same full-bleed value as the Office
    editor and the Files workspace, instead of inline-only padding.
  - Toolbar, stage, filmstrip, properties and error-row padding now read
    `var(--difm-compact-page-gutter, var(--space-4))`, so the chrome supplies exactly one gutter.
- `features/library-media/src/react/files/files.css`
  - Folders drop/list margin, status row and notice now use the host gutter variable.
- `features/library-media/src/react/files/viewer.css`
  - Viewer heading and notice now use the host gutter variable.
- `apps/desktop/src/renderer/styles.css`
  - The file viewer's `margin-inline` now targets only `.difm-embedded-editor[data-office='true']`.
    Slides already pads its toolbar, stage, filmstrip and properties, so it no longer receives the
    viewer margin as well as its own gutter.

Pages affected: Slides editor; Folders/Files list; the file viewer heading and notice. Inner card
padding was not changed.

## Test

`apps/desktop/src/renderer/page-layout.test.ts` gains
"keeps one page gutter: pages add no padding and full-bleed workspaces re-apply the same gutter":

- `.difm-page-content` still pads with `var(--difm-compact-page-gutter)`.
- Standard page roots (`.difm-page`, `.difm-office-list`, `.difm-deck-list`, `.difm-pdfs-list`,
  `.difm-calendar`, `.difm-trash`) declare no padding of their own.
- Every `.difm-page-content` override in the collected feature CSS declares only zero (JSDOM
  normalizes `padding: 0` to `0px`), never a different inset.
- The Slides toolbar, filmstrip and stage end their padding with the host gutter token.

A second case, "keeps one page gutter when the viewer embeds Slides or Office", renders the viewer
nested in a file workspace: the deck content zeroes its inline padding, and the viewer margin rule
covers Office only, never Slides.

The layout helper now has one `declared(selector, property)` reader (the name and shape used by
#86's chat-panel case) instead of a separate `declaration` helper. #86 is not merged into this
branch, so its `declaredIn` media-query reader stays on that branch; this branch does not duplicate
it.

The CSS changes touch `slides.css`, `files.css` and `viewer.css`, which #90 also restyles. #90 owns
that restyle; this branch keeps its gutter edits minimal and token-based so the merge only has to
choose #90's visual values and keep these gutter lines.

## Run

Ran the one touched test file with Node 24 and the source condition (no repository build):

`pnpm exec tsx --conditions=@difm/source --tsconfig <temp tsconfig> --import ./apps/desktop/scripts/register-test-renderer.mjs --test apps/desktop/src/renderer/page-layout.test.ts`

5 passed, 0 failed. With the `styles.css` change reverted, the nested-viewer case fails on
`doesNotMatch` (the margin rule still names `.difm-slides-editor`). The temp tsconfig only broadens
the renderer tsconfig's `include` so tsx applies its `jsx: react-jsx` to feature sources; it is not
committed. No browser hand-check was possible in this checkout.

Root: Page padding was re-declared per feature instead of coming from the one host gutter token,
so full-height workspaces stacked their own inset on top of or beside the host's.
