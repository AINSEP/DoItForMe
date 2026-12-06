# Studio Design samples · 2026-12-06

- Ported the Apache-2.0 Jenzi assets with attribution. The new **Samples** board starts with twelve editable, offline phone screens and three canvas text headings. Both host builds copy the assets next to the loader.
- `design.board.addSamples` creates the entire board in one store operation and returns its ID and route without navigating or changing another board. The English and Spanish board-list action calls the same command and opens the returned route. Also updated assistant guidance and route/tool parity. No frozen files changed.
- `node --check` passed on all eight changed `.ts` files. Native Node syntax checking does not cover the `.tsx` renderer, JSON, HTML or CSS. No install was needed because `node_modules` was already present. No gates, lint, typecheck, build, tests, evals, journeys, browser downloads or hand-checks ran locally.
- Cloud verification is pending. Try the empty-state and populated-list actions, then ask the assistant for samples. Confirm each call gets a different board ID and leaves previous boards intact. Check that all three rows render offline and that the command alone does not navigate.
