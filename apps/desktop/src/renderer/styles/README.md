# DIFM design system

Every color, font, size, spacing, radius, shadow and motion value in the renderer comes from the
CSS variables in this folder. `index.css` imports them in order and `../styles.css` imports
`index.css` once. Page and component stylesheets only use `var(--…)`.
`jini-bridge.css` feeds the same values into Jini's `--jini-*` variables, so Jini components and
the chat pane change with the app.

## Quick changes

| I want to change…      | Edit                                                                 |
| ---------------------- | -------------------------------------------------------------------- |
| The body font          | `typography.css`: swap the `@import` and `--font-ui`                 |
| The heading font       | `typography.css`: `--font-display`                                   |
| The code font          | `typography.css`: `--font-mono`                                      |
| Text sizes             | `typography.css`: `--text-*` (body text is `--text-md`)              |
| The accent color       | `theme-light.css` `--light-accent` and `theme-dark.css` `--dark-accent` (and `-accent-ink`, the text on it) |
| Any light/dark color   | `theme-light.css` / `theme-dark.css`, same name with `light-`/`dark-` |
| Corner roundness       | `tokens.css`: `--radius` (every corner is a multiple of it)          |
| Spacing / density      | `tokens.css`: `--density` (1 default, .875 compact) or a `--space-*` |
| Control height         | `tokens.css`: `--control-size`                                       |
| Animation speed        | `tokens.css`: `--duration-*`, `--ease-*`                             |
| Shadows                | geometry in `tokens.css` `--shadow-*`, color in the theme files      |

New fonts: `npm i @fontsource-variable/<name> --workspace apps/desktop`, replace the `@import` line
at the top of `typography.css`, and put the family name first in `--font-ui` or `--font-display`.

## Files

- `typography.css`: font imports, families, size scale, weights, line heights and text roles
  (`--font-body`, `--font-page-title`, `--card-title`, `--font-label`, `--font-code`).
- `tokens.css`: raw scales (spacing, radius, control sizes, shadow geometry, motion, z-index) and
  fixed colors that never follow the theme (paper, media, PDF signing tabs, alert banners).
- `theme-light.css`, `theme-dark.css`: the palette for each mode (`--light-*`, `--dark-*`).
- `color-roles.css`: the role names pages use (`--bg`, `--surface`, `--fg`, `--muted`, `--border`,
  `--accent`, `--danger`, `--success`, `--warning`, `--chart-color-*`…), each picking its light or
  dark value with `light-dark()`. You rarely edit it.
- `jini-bridge.css`: maps the tokens into Jini (`--jini-*`, `--jini-chat-*`, `--jini-admin-*`).
- `base.css`: page defaults and every native control (text, search, email, number, password, date,
  file, select, textarea, checkbox, radio, range, color, unclassed buttons, fieldset) with focus,
  hover, disabled, read-only, error (`aria-invalid="true"`) and placeholder states. The rules use
  `:where()`, so any class in a page stylesheet overrides them.

## Rules for page CSS

- No hex, rgb or named colors: use a role (`--fg`, `--surface-2`, `--danger`…) or add one.
- No raw `px` for spacing, font sizes or radii: use `--space-*`, `--text-*`, `--r-*`.
- Fonts only through `--font-ui`, `--font-display`, `--font-mono` or a role.
- Don't restyle inputs per page unless the page needs something different from `base.css`.
