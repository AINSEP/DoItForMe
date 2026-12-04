# DIFM design system

DIFM looks the way Jini (and so Open Marketing) looks: Jini's stylesheets and theme mechanism are the
source of truth, and DIFM only adds a small theme on top.

## Load order (`../styles.css`)

1. `@jini-ai/ui/styles/variables.css`: the `--jini-*` token contract.
2. `@jini-ai/ui/admin-widgets.css`, `@jini-ai/ui-kit/react/native/styles.css`: Jini widget styles.
3. `index.css`, which loads `difm-theme.css`, `themes.css`, `jini-components.css`, `base.css`.

## Where things live

| I want to change…                   | Edit                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------- |
| Palette (both schemes), accent      | `../theme/difm-theme.ts` (`difmAdminTheme`, applied by `applyAdminTheme`)           |
| Fonts                               | `difm-theme.ts` `fonts` (stacks); the Inter/Geist switch is `data-font` + `--font-sans` |
| Panel, rail, overlay, control roles | `difm-theme.css` (scoped `--jini-*` overrides, Modernist-style)                    |
| Corner radius                       | `difm-theme.css` `--jini-radius-xs/sm/md/lg` (the sidebar keeps `--r-nav`, 6px)     |
| Spacing, type scale, sizes, motion  | `themes.css`                                                                       |
| DIFM's own color names (`--bg`, `--surface`, `--fg`, `--accent`…) | `themes.css` "COLOR ROLES": every one points at a `--jini-*` token |
| Native form controls                | `base.css`                                                                         |
| Chat pane / MCP-UI / install card   | `jini-components.css`                                                              |

`data-theme="light|dark"` (set by Jini's theme hook) is mirrored onto `data-color-scheme`, which is
what Jini's tokens flip on (`../theme/difm-theme.ts`). Pages and components only use `var(--…)`.
