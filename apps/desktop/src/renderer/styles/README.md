# DIFM design system

DIFM looks the way Jini (and so Open Marketing) looks: Jini's stylesheets and theme mechanism are the
source of truth, and DIFM only adds a small theme on top.

## Load order (`../styles.css`)

`styles.css` first declares the cascade layers `host-base, jini-plugin, host-match, overrides, custom` (the
Jini plugin CSS contract). Only `base.css` element defaults are layered (`host-base`); everything else stays
unlayered, and unlayered rules beat every layer. The focus ring, placeholder and error-state rules in `base.css`
are unlayered too, so Jini's zero-specificity rules don't replace them. The command palette's field and keycaps use
`revert-layer` to get those defaults back.

1. `@jini-ai/ui/styles/variables.css`: the `--jini-*` token contract.
2. `@jini-ai/ui/admin-widgets.css`, `@jini-ai/ui-kit/react/native/styles.css`: Jini widget styles.
3. `index.css`, which loads `difm-theme.css`, `themes.css`, `jini-components.css`, `base.css`, and `light-neutral.css`.

## Where things live

| I want to change…                   | Edit                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------- |
| Palette (both schemes), accent      | `../../themes/difm/theme.css`, the default theme, painted by `../theme/theming.ts`  |
| Fonts                               | `themes.css` (stacks); the default theme points Jini's `--font-ui` and `--font-display` at `--font-sans`. Settings saves Inter or Geist in the profile, and `data-font` selects `--font-sans`. |
| Panel, rail, overlay, control roles | `difm-theme.css` (scoped `--jini-*` overrides, Modernist-style)                    |
| Corner radius                       | `difm-theme.css` `--jini-radius-xs/sm/md/lg` (the sidebar keeps `--r-nav`, 6px)     |
| Spacing, type scale, sizes, motion  | `themes.css`                                                                       |
| DIFM's own color names (`--bg`, `--surface`, `--fg`, `--accent`…) | `themes.css` "COLOR ROLES": every one points at a `--jini-*` token |
| Native form controls                | `base.css`                                                                         |
| Light-scheme component overrides    | `light-neutral.css`                                                                |
| Chat pane / MCP-UI / install card   | `jini-components.css`                                                              |

Jini's theme painter (`../theme/theming.ts`) sets `data-theme="light|dark"` and `data-color-scheme` on
`<html>`; theme sheets flip on the latter. Pages and components only use `var(--…)`.
