# Audit 24 - hard-coded colors and grey fills, both themes

- Repo: DoItForMe, `main` (`3a4dff52` is the last merge; checkout also carries `eef05dae`).
- Kind: audit only. No source file was edited; this report is the only new file.
- Scope: `features plugins apps/desktop/src/renderer`, plus `packages/`, `apps/chrome-extension` and `apps/desktop/src/main` for completeness.
- Method: `rg` is not installed in this CI image, so the brief's sweep was run with `grep -rnE` over `*.css`, `*.tsx` and `*.ts`, then every hit was opened and judged against the token system in `apps/desktop/src/renderer/styles/themes.css` and `styles/difm-theme.css`.
- Headline: 4 findings (1 medium, 3 low), 0 high. All 66 grey `--surface-2` fills were reviewed: none is a confirmed page-surface bug, 1 is worth a design look. No `--gray-*` variables exist in this repo (grep: 0 matches), so that half of the brief has no target.

## Summary table (grouped by page)

| Page | file:line | Value | Theme it breaks | Should be |
| --- | --- | --- | --- | --- |
| Views / plugin widget (Status Board) | `plugins/agent/workspace-starter/ui/board.tsx:21` | `color: '#243346'`, `background: '#f4f7fa'` | dark (stays a light island) | `--fg` / `--surface` (host-injected) or `light-dark()` pairs |
| Views / plugin widget | `plugins/agent/workspace-starter/ui/board.tsx:24` | `background: '#e6edf4'` | dark | `--surface-2` (or `light-dark(#e6edf4, #1c1c22)`) |
| Views / plugin widget | `plugins/agent/workspace-starter/ui/board.tsx:28` | `background: '#fff'` | dark | `--surface` (or `light-dark(#fff, #18181c)`) |
| Views / plugin widget | `plugins/agent/workspace-starter/ui/board.tsx:29` | `border: '1px solid #aabed2'` | dark | `--border-strong` (or `light-dark(#aabed2, #303037)`) |
| Views / plugin widget | `plugins/agent/workspace-starter/ui/board.tsx:30` | `color: '#4c6077'` | dark | `--muted` (or `light-dark(#4c6077, #9b9ba5)`) |
| Documents / word editor | `packages/editor/src/editor.css:78` | `background: white` | dark (latent: currently overridden) | `var(--paper)` (or `var(--surface)`) |
| Documents / word editor | `packages/editor/src/editor.css:79` | `color: #222` | dark (latent) | `var(--paper-ink)` (or `var(--fg)`) |
| Documents / word editor | `packages/editor/src/editor.css:80` | `border: 1px solid #d1d5db` | dark (latent) | `var(--print-border)` (or `var(--border)`) |
| Computer-use overlay | `apps/desktop/src/main/computer-use/native-controls.ts:29` | `backgroundColor: '#20121a'` | both (fixed brand color) | named constant, or a theme pair if it should follow the app |
| App startup / native chrome | `apps/desktop/src/renderer/appearance.ts:20` | `root.style.colorScheme = resolved` (OS value, set once) | wrong-scheme native controls when saved theme != OS | set in `syncColorScheme` from `data-theme` |

## Findings

### F1 (Medium) - Workspace Starter board widget hard-codes a light palette, and the widget iframe receives no theme

Evidence:
- `plugins/agent/workspace-starter/ui/board.tsx:21` `color: '#243346'`, `background: '#f4f7fa'`; `:24` `background: '#e6edf4'`; `:28` `background: '#fff'`; `:29` `border: '1px solid #aabed2'`; `:30` `color: '#4c6077'`. Five fixed light values, no dark counterpart.
- The widget runs in a sandboxed iframe (`plugins/agent/workspace-starter/plugin.json:33-34`, `"runtime": { "kind": "sandbox", "entry": "ui/board.js" }`) whose document is built by `features/views-design/src/adapters/views/widget-frame.ts:48`: `<!doctype html><html lang="en">...` with no `color-scheme`, no theme class and no `--jini-*`/`--surface` tokens. The iframe therefore always starts in the default light scheme, in both app themes.
- The host frame around it is grey (`features/views-design/src/react/views/views.css:51` `.difm-plugin-widget { background: var(--surface-2) }`), so in dark mode a dark grey frame wraps a bright light widget.
- The sibling starter page already does the right thing: `plugins/agent/workspace-starter/ui/workspace.tsx:18` sets `:root { color-scheme: light dark; ... }` and styles nothing with fixed colors.

Why it matters: this is the template new widgets are copied from, and it is the only TSX file in the repo with hard-coded colors (full sweep). It also escapes the `difm/theme-values` lint, whose TSX scope is `plugins/agent/*/src/react` (`apps/desktop/eslint.config.mjs:16,54`) - the board lives in `plugins/agent/workspace-starter/ui/`.

Fix plan (units U1, U2, U6 below).

### F2 (Low) - Paged word-editor page hard-codes white/#222/#d1d5db; the declarations are currently dead

Evidence:
- `packages/editor/src/editor.css:72-81` (`.difm-word-processor[data-paged='true'] .tiptap`): `background: white; color: #222; border: 1px solid #d1d5db;`.
- `packages/editor/src/editor.css:118-122` (`.difm-word-processor .tiptap.ProseMirror`) sets `background: var(--surface, Canvas); color: var(--fg, CanvasText); border: 1px solid var(--border, ...)`. Both selectors have specificity (0,3,0) and the second comes later, so it wins: the paged colors never render. `data-paged` defaults to true (`packages/editor/src/document.tsx:127,178`).
- The two hexes are already tracked debt in `development/quality/guard-baseline.json:1252-1263` (`lint/difm/theme-values`, 2 color entries for `editor.css`). The `white` keyword is not caught by the rule (`apps/desktop/eslint-renderer-ui.mjs:243` checks hex/rgb/hsl only).

Why it matters: it violates `development/design-system.md:3,37` ("No hard-coded hex ... outside the theme files"), and it is a trap: any specificity change turns the page permanently white with dark text in dark mode. Today's rendered result is theme-aware, so this is latent, not visible.

Fix plan (unit U3).

### F3 (Low) - Computer-use overlay window uses a fixed background color

Evidence:
- `apps/desktop/src/main/computer-use/native-controls.ts:29` `backgroundColor: '#20121a'` on the `BrowserWindow` options.

Why it matters: it is a raw hex outside a theme file (design-system rule), but this is a native main-process window with no access to the renderer theme, and the color looks like a deliberate brand/overlay color. Low: document it or leave it.

Fix plan (unit U4).

### F4 (Low, needs a hand-check) - `color-scheme` is pinned to the OS value and never follows the saved theme

Evidence:
- `apps/desktop/src/renderer/appearance.ts:17-20`: on first paint, if `data-theme` is unset, it resolves the OS preference and sets `root.style.colorScheme = resolved` as an inline style.
- Later the saved theme is applied by setting `data-theme`; `apps/desktop/src/renderer/theme/difm-theme.ts:35-38` mirrors it onto `data-color-scheme` but never updates `style.colorScheme`.
- Inline style beats any stylesheet, so with OS light + saved dark (or the reverse) native widgets (scrollbars, date pickers, select popups) can stay in the OS scheme.

Why low: I could not verify Jini's own `variables.css` in this checkout (no `node_modules`), and it may set `color-scheme` from `[data-color-scheme]` - which the inline style would still override. Confirm with the browser hand-check "OS light, saved theme dark".

Fix plan (unit U5).

## Fixed-color inventory that is intentional (no action)

| file:line | Value | Why it is correct |
| --- | --- | --- |
| `apps/desktop/src/renderer/theme/difm-theme.ts:16-21` | light/dark palette hexes | The palette source of truth; design-system.md:6. |
| `apps/desktop/src/renderer/styles/difm-theme.css:10-46` | `--jini-*` role hexes per scheme | Token definitions, the one allowed place; design-system.md:7. |
| `apps/desktop/src/renderer/styles/themes.css:153-179` | `--fixed-*`, `--paper*`, `--media-*`, `--sign-*`, `--banner-*` | "Colors that never follow light or dark: things drawn on documents, media, alerts" - used only in those contexts (verified by grep). |
| `features/views-design/src/react/views/embedded-editors.css:38-39` | `background: var(--paper); color: var(--fixed-black)` | Inside `@media print`. |
| `features/admin/src/react/settings.css:63` | `background: var(--fixed-white)` | Toggle knob; pairs with `--accent`/`--control-off` track in both themes. |
| `features/documents/src/react/pdf/pdf.css:32,36,47,92,95,136` | `--paper`, `--paper-ink`, `--sign-*`, `--fixed-ink` | PDF page, signing tabs and signature preview - document surfaces. |
| `features/documents/src/react/slides/slide-dialogs.css:25` | `background: var(--paper)` | Slide page preview. |
| `features/library-media/src/react/library.css:28,43` | `--media-scrim`, `--media-ink`, `--media-bg` | Video/photo stage. |
| `features/extensions/src/react/action-modes/action-modes.css:12-13` | `--banner-*` | Browser/computer action banners (alert-like, deliberately fixed). |
| `features/documents/src/react/slides/slide-design.ts:7-10` | deck palettes `#F8F7F2`... | Presentation content palettes ("Slide canvases use each deck's presentation palette", theme-2026-12-02.md:3). |
| `features/chat/src/adapters/phone-artifacts.ts:20,23` | `fill="#315f9d"`, `#fff`, `#18283b` | Colors baked into generated PNG artifacts (an image, not UI chrome). |
| `features/library-media/src/adapters/sharp-worker.ts:28,42,71` | `#fff`, `#00000000` | Image processing (flatten for JPEG), not UI. |
| `packages/editor/src/simple-controls.tsx:152-153` | text/highlight palette | User-chosen content colors; already baselined (12 `theme-values` entries) in `development/quality/guard-baseline.json:1294+`. |
| `apps/chrome-extension/popup.css:7` | `light-dark(#922416, #ffb5a8)` | Correct: `color-scheme: light dark` is set at `popup.css:1`. |

## Grey-fill review (66 `background: var(--surface-2)` uses)

All use theme tokens, so none breaks either theme; `--surface-2` is `#f6f6f8` in light and `#18181c` in dark (`styles/difm-theme.css`, `theme/difm-theme.ts:16,20`). Judged by "should this be the page surface (`--surface`)":

| file:line | Selector | Verdict |
| --- | --- | --- |
| `features/library-media/src/react/files/viewer.css:13` | `.difm-file-viewer-content` (full content pane) | Only one worth a design look. If the viewer is a stage behind previews, keep; if it is a page, use `var(--surface)` like `.difm-page-content`. |
| `features/documents/src/react/pdf/pdf.css:27` | `.difm-pdf-stage` | Keep - grey stage so the white PDF page stands out. |
| `features/documents/src/react/slides/slides.css:35` | `.difm-slides-editor` | Keep - canvas around the slide. |
| `features/tasks/src/react/board/tasks.css:29` | `.difm-task-column` | Keep - kanban column convention. |
| `features/views-design/src/react/views/views.css:51` | `.difm-plugin-widget` | Keep the frame, but see F1: the widget inside never matches it in dark mode. |
| `apps/desktop/src/renderer/components/assistant.css:46` | `.jini-composer` | Keep - `difm-theme.css:21` documents the chat input as the one grey surface. |
| remaining 60 uses (chips, badges, table headers, hover/unread rows, code panes, inputs, thumbnails) | - | Keep - component-level neutral lifts, all token-driven. |

## Checks that came back clean

- No component CSS forks on the OS scheme: no `@media (prefers-color-scheme)` anywhere in app CSS; `light-dark()` only in the Chrome popup (which sets `color-scheme`). Theme overrides are centralized (`[data-theme]` rules only in `styles.css`, `light-neutral.css`, `jini-components.css`, `difm-theme.css`).
- No yellow-as-text on white: every `color:` accent use goes through `--accent-text` (black in light, `#ffd25e` in dark); `background: var(--accent)` is always paired with `--accent-ink`.
- No `color-mix()` with literal black/white outside theme files; no `stop-color`/`flood-color` literals; no hard-coded `box-shadow` colors outside theme files.
- TSX inline colors: after the board widget, the only inline color values are `var(--fg)` / `var(--surface)` (theme-aware).
- `--paper*`, `--media-*`, `--sign-*`, `--banner-*`, `--fixed-*` are used only on document/media/banner surfaces (grep-verified).
- `features/views-design/src/react/views/EmbeddedSheet.tsx:118-142` follows `data-theme` into the Univer grid (`dark: isDark()`, `setDark` on mutation) - correct.

## Fix plan (small independent units)

| Unit | Files | Change | Size | Verify |
| --- | --- | --- | --- | --- |
| U1 | `plugins/agent/workspace-starter/ui/board.tsx` | Move the five inline hexes into a `<style>` block with local custom properties; use `color-scheme: light dark` + `light-dark()` pairs (same pattern as `workspace.tsx:18`). No behavior change. | S | Widget in both themes; `pnpm run check:quick`. |
| U2 | `features/views-design/src/adapters/views/widget-frame.ts`, `features/views-design/src/react/views/widgets.ts`, `plugins/agent/workspace-starter/ui/board.tsx` | Inject the app's resolved scheme into the widget document (e.g. a `:root{color-scheme:...}` style or a `--difm-color-scheme` value in the mount payload) so widget UI follows the app theme, not the OS. | M | Mount the board widget in light and dark; no console CSP errors. |
| U3 | `packages/editor/src/editor.css` | Either delete the dead `background: white; color: #222; border: ... #d1d5db` (lines 78-80) or tokenize them to `var(--paper)` / `var(--paper-ink)` / `var(--print-border)`; refresh `development/quality/guard-baseline.json` with `pnpm run guards:capture`. | S | Paged and unpaged word editor in both themes. |
| U4 | `apps/desktop/src/main/computer-use/native-controls.ts` | Hoist `#20121a` into a named constant with a comment (brand overlay), or derive it from a theme pair if it must follow the app. | XS | Visual check of the computer-use overlay. |
| U5 | `apps/desktop/src/renderer/appearance.ts`, `apps/desktop/src/renderer/theme/difm-theme.ts` | Set `root.style.colorScheme` (or drop the inline and rely on `data-color-scheme` CSS) inside `syncColorScheme` so it follows `data-theme`. | XS | Hand-check: OS light + saved dark, then reverse; native scrollbars/date pickers. |
| U6 | `apps/desktop/eslint.config.mjs` | Add `plugins/agent/*/ui` to the `theme-values` TSX scope so widget templates cannot regress. | XS | Introduce the rule, confirm board.tsx fails before U1 and passes after. |

Suggested order: U1 -> U3 -> U5 -> U4 -> U2 -> U6 (U1 first because it is the only user-visible bug).

## Not verified / caveats

- Per the owner rule for tonight I ran no tests, builds, type checks or linters; the verification column above is for the fixing session.
- No browser hand-check was possible in this audit, so F4 is reasoned from the cascade, not observed.
- `@jini-ai/*` packages are not installed in this checkout, so I could not read Jini's `variables.css` to confirm how it sets `color-scheme` or whether any Jini component ships its own fixed colors.
- The audit brief's `rg` command could not run here (`rg: command not found`); results came from `grep -rnE` with the same patterns, which is equivalent for this file set.
