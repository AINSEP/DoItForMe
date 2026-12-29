# DIFM design system

Everything visual is drawn from tokens. No hard-coded hex, rgba, px font sizes or font families outside the theme files (a lint rule enforces this).

## Where the tokens live
- `apps/desktop/src/themes/difm/theme.css`: the default theme's palette, painted by `apps/desktop/src/renderer/theme/theming.ts`.
- `apps/desktop/src/renderer/styles/difm-theme.css`: `--jini-*` roles per colour scheme (light / dark).
- `apps/desktop/src/renderer/styles/themes.css`: maps DIFM names onto `--jini-*`: `--fg`, `--muted`, `--accent`, `--accent-dim`, `--accent-text`, `--surface*`, `--border*`, `--space-*`, `--r-*`, `--text-*`, `--shadow-*`.
- Shared Jini CSS (`@jini-ai/ui/styles/variables.css`, `admin-widgets.css`) and its classes (`.jini-seg-control`, `.jini-seg-btn`): reuse before inventing.
- Visual reference: Open Marketing studio (read-only).

## Brand rules
- Accent is Bumble yellow `#ffc629` with black ink in BOTH themes.
- `--accent-text` is the readable accent for text and icons: black in light, `#ffd25e` in dark. Never yellow text on white.
- Light-mode links are amber `#8a5a00`.
- Logo: the clipboard mascot. The full drawing is `apps/desktop/build/icon.svg` (rendered to `icon.png` for the Dock and app icon); the face-only drawing for small sizes is `renderer/public/logo-mark.svg` and `favicon.svg`.
- Secondary text is near-black (light) or near-white (dark). No washed-out grey.
- No purple (`#5b34e5`, `#6d4aff`, `#4b25c9`, `#a996ff`) anywhere.

## Adding a colour
1. Add the role to `--jini-*` for both schemes in `styles/difm-theme.css` (and `themes/difm/theme.css` if it is brand-level).
2. Expose it as a DIFM name in `styles/themes.css`.
3. Use the DIFM name in components. Check contrast in light AND dark.

## Buttons
- `.difm-button` (and unclassed buttons) size to their content (`inline-size: fit-content`), so they never stretch in flex-column or grid parents.
- Full width is opt-in: add `.is-block` (`inline-size: 100%`). Current exceptions: PDF signing footer CTA, Slides asset-list rows.
- Neutral: white fill with black ink in dark mode, white outlined in light mode. Primary (`.is-primary`): Bumble yellow, black ink. Tonal (`.is-tonal`): yellow tint.
- Height is `--control-size`; never set widths or heights on buttons by hand.

## Do
- Use `var(--text-*)`, `var(--space-*)`, `var(--r-*)`, `var(--shadow-*)`, `color-mix()` on tokens for tints.
- Reuse Jini classes and the notification-popover shape for popovers.
- Icon-only buttons get translated tooltips.

## Don't
- Hex, `rgb()/rgba()`, raw `px` font sizes, `color: grey`, hand-rolled shadows.
- Per-component light/dark colour forks: change the token instead.
- Edit `@jini-ai/*`.
