# Renderer UI swap audit

On `origin/main` at `d0eab15c`, the four requested components still use local implementations. The app's lockfile resolves `@jini-ai/ui` to 0.7.23 and `@jini-ai/ui-kit` to 0.7.12. The npm registry returned 404 for both packages at 0.7.28. This audit uses the installed exports at the app's locked versions.

- JINI GAP: TabBar needs vertical orientation with Up/Down automatic activation and group headings, plus caller-supplied tab IDs and aria-controls in both orientations.
- JINI GAP: UI Kit IconButton needs a native title tooltip and an activation callback that provides the original button event and currentTarget.
- JINI GAP: TracedErrorBoundary needs a host-rendered fallback with the incident reference and a reset callback so DIFM can preserve its recovery copy, hidden mode and route retry.

## Behavior checked

- **Tab lists.** Jini's `TabBar` handles horizontal Left/Right and Home/End with wraparound, focus movement and immediate selection. `SectionTabs` also uses Left/Right and Home/End, but each tab has an ID consumed by the shared panel's `aria-labelledby` and an `aria-controls` pointing back to that panel. `SideTabs` uses the same IDs, grouped headings, Up/Down and Home/End, and a native picker at narrow container widths. Jini's draggable `TabStrip` has a different interaction contract and cannot supply the missing tab-to-panel links.
- **IconButton.** The native kit backend renders a real button with a ref, disabled state, accessible name and content slot. It invokes `onPress({})` and has no title prop or title metadata slot. Library/Media uses `event.currentTarget` to restore focus after its picker or new-folder dialog.
- **Recovery boundaries.** Jini exports `TracedErrorBoundary` from `@jini-ai/ui`. It traces failures and delegates to `KitErrorBoundary`, whose fixed fallback shows a title, optional incident reference and one retry button. DIFM renders its local error ID, clipboard action and recording-failure copy, supports a hidden fallback and listens for the host recovery event. The first page recovery remounts the failed subtree and a second recovery reloads the renderer.

Swapped components and DIFM production lines removed: 0. Existing tests changed: 0. New parity tests: 0, since no Jini behavior replaces a local implementation. The conservative choice is to keep the current UI and ID contracts until the corresponding package APIs are available. The Jini UI/UX design skill and the app's Jini variable imports were reviewed. No CSS or stored-data changes were needed.

The three package imports resolved at runtime. Static markup confirmed that TabBar emits neither tab IDs nor `aria-controls`, and the native IconButton emits an accessible label without a title. A direct keyboard resolver check confirmed Left/Right wraparound and Home/End selection, with Up/Down returning no target.

Cloud verification passed with pnpm 10.33.2 and `DIFM_GUARD_BASE=d0eab15c7988870ed014e3f35ea1897224dc5ed9`: full gates and the quick checks. Automated test suite cases run before/after: 0/0. No AI evals or scripted journeys ran.
