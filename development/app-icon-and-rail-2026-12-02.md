# App icon + rail click-to-expand (2026-12-02)

## App icon (owner: "a tasklist")
- Source: `apps/desktop/build/icon.svg` (checklist: two checked rows, one open, on a charcoal rounded square; neutral theme colours).
- `apps/desktop/build/icon.png` (1024×1024, transparent corners) rendered from the SVG with AppKit. electron-builder picks it up from `buildResources: build` for the macOS .icns and the Windows .ico.
- Dev runs: `src/main/index.ts` sets the Dock icon from `build/icon.png` when not packaged.
- Browser mode: `src/renderer/public/favicon.svg` + `<link rel="icon">` in `src/renderer/index.html`.
- The tray icon (16px checkbox bitmap in `background-residency.ts`) is unchanged.

## Collapsed rail: click blank space to expand
- `AppSidebar.tsx` uses Jini's exported `useSidebarEmptyClickToggle` hook (no Jini edit). It only expands, because the wrapper calls `toggleRail` only while collapsed. Icons, buttons and links keep their own clicks (Jini's control selector skips them).
- Drag-to-reorder: sortable-nav is already disabled in rail mode, and the hook ignores clicks that end a drag (movement threshold) or a text selection.

## Checks
- `npm run gates`: green (lint, typecheck, build, parity); favicon.svg lands in dist/renderer. A browser hand-check was not run: the Mac was overloaded (load ~400) and the owner asked for fewer dev servers.
