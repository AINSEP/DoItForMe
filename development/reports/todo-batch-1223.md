# Full check of `feat/todo-batch-1223` (PR #315), 2026-12-23

Node 24, Linux cloud container, synthetic engine. Final run is on merge `77d4082e` (`origin/main` 773b863a, with #313 and #314).

## The two failing tool-coverage cases

Both failed 3 of 3 runs on the branch and passed 3 of 3 on `origin/main` 68129384, running `behavior-c.test.mjs` alone.
A real break from this branch, not load. Both come from a7accdac (the web host serves built pages), not the Library
mail-attachment changes. Fixed in `31976cf3`; the file then passed 10/10 three times.

### PDFs: a product bug
- Failure: the viewer never showed "2 / 2". The page said "The PDF viewer worker could not be initialized."
- Why: the browser refused the worker. The build inlines it as a `blob:` worker.
- Why: the host's header had `script-src 'self'` and no `worker-src`, so `script-src` applied to workers.
- Why it was unseen: the Vite server served the worker as a same-origin file, so the header never refused it.
- Effect: no PDF opened in the web host. The packaged desktop app loads files and gets no such header.
- Fix: the header allows `worker-src 'self' blob:`, the same as the page's own policy.

### Docs: a test-tooling break
- Failure: `Failed to fetch dynamically imported module: /live-document.ts`.
- Why: the fixture imported a renderer source file, which only the Vite server can serve.
- Same pattern in two eval helpers and `development/om-lessons/timing.mjs`.
- Fix: the renderer publishes `window.difmHarness` (`apps/desktop/src/renderer/harness.ts`) and all four use it.

Root: serving built pages changed two things only the Vite server had allowed. Layer: app.

## Results

| Part | Exit | Result |
| --- | --- | --- |
| `pnpm run gates` | 0 | pass |
| `pnpm run guards` | 0 | pass |
| `pnpm run guards:fixtures` | 0 | pass |
| `pnpm run features:check` | 0 | pass |
| `pnpm test` | 0 | 147/147, 655/655, 626/626, 0 skipped |
| `pnpm run tool-coverage` (all files) | 0 | 173/173, 0 skipped; catalog 646, executable 525, covered 525, unavailable 121, failures 0 |

The same parts also passed before `main` moved. The only merge conflict was two added entries in
`development/quality/why-rewordings.json`; both are kept. One existing header assertion in `built-renderer.test.ts`
was updated to the new exact header.

## Not run

- AI evals, so the two changed eval helpers were not run through an eval. In the built page the three harness
  functions exist, and the two the evals and timing script use return without error.
- `development/om-lessons/timing.mjs`.
- Sign-ins, real engines, scripted journeys, a manual click-through, macOS/Windows packaging.
- The private lessons tracker is not reachable from the cloud: the two bugs above still need recording there.
