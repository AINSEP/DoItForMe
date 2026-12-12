# Middle pane layout check

The before images use ad007690. The after images use the updated styles.
Both sets use the browser-mode dev server with the assistant open, a temporary workspace,
one synthetic to-do and built-in examples. Playwright drove installed headless Chromium
at 1440 × 900 because the bundled browser download returned HTTP 403.

The To-do detail card already filled the padded content box. Reducing each gutter
from 40 to 16 CSS pixels increased its width from 748 to 796 in an 828-pixel pane.
Goals appear inside the task card. Learning already collapsed its unused detail column.

The page scroller had no horizontal overflow on the ten pictured routes or on
Settings, Secrets and Plugins. At 1920 × 1000 with chat closed, To-do detail,
Settings and the PDF, Docs, Sheets and Slides lists each used 1663 of 1695 pixels.

The three layout tests and `pnpm run check:quick` passed. After building the workspaces,
run the targeted tests from `apps/desktop` with the renderer fixture enabled.

```sh
pnpm exec tsx --tsconfig tsconfig.renderer.json --import ./scripts/register-test-renderer.mjs --test src/renderer/page-layout.test.ts
```

These checks did not cover native desktop builds,
live engine actions, populated document editors, or other themes and densities.
