# DIFM design system

DIFM looks the way Jini (and so Open Marketing) looks: Jini's stylesheets and theme mechanism are the
source of truth, and DIFM only adds a small theme on top.

## Load order (`../styles.css`)

1. `@jini-ai/ui/styles/variables.css`: the `--jini-*` token contract.
2. `@jini-ai/ui/admin-widgets.css`, `@jini-ai/ui-kit/react/native/styles.css`: Jini widget styles.
3. `index.css`, which loads `difm-theme.css`, `themes.css`, `jini-components.css`, `base.css`, and `light-neutral.css`.
4. `../pages/pages.css` and `../components/assistant.css`: page and chat building blocks (`.difm-page`, `.difm-card`, `.difm-button`, `.difm-icon-button`, `.difm-empty-state`, the chat pane).

Feature packages carry their own styles next to their React entry (for example
`features/documents/src/react/slides/slides.css`), and those files use the same tokens: no hex colors,
no raw font sizes, and `--surface`/`--hover-bg`/`--selected-bg` instead of bespoke grey fills.

## Where things live

| I want to change…                   | Edit                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------- |
| Palette (both schemes), accent      | `../theme/difm-theme.ts` (`difmAdminTheme`, applied by `applyAdminTheme`)           |
| Fonts                               | `themes.css` (stacks); Jini consumes the stacks through `difm-theme.ts`. Settings saves Inter or Geist in the profile, and `data-font` selects `--font-sans`. |
| Panel, rail, overlay, control roles | `difm-theme.css` (scoped `--jini-*` overrides, Modernist-style)                    |
| Corner radius                       | `difm-theme.css` `--jini-radius-xs/sm/md/lg` (the sidebar keeps `--r-nav`, 6px)     |
| Spacing, type scale, sizes, motion  | `themes.css`                                                                       |
| DIFM's own color names (`--bg`, `--surface`, `--fg`, `--accent`…) | `themes.css` "COLOR ROLES": every one points at a `--jini-*` token |
| Native form controls                | `base.css`                                                                         |
| Light-scheme component overrides    | `light-neutral.css`                                                                |
| Chat pane / MCP-UI / install card   | `jini-components.css`                                                              |

`data-theme="light|dark"` (set by Jini's theme hook) is mirrored onto `data-color-scheme`, which is
what Jini's tokens flip on (`../theme/difm-theme.ts`). Pages and components only use `var(--…)`.
