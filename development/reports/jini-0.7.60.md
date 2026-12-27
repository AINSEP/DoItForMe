# Jini 0.7.60 and keyboard focus verification

The draft branch started from `origin/main` at `18609b75`. The release comparison covered all 32 Jini packages. Their published export paths matched 0.7.59. The declaration changes added approval detail to Chat and run scope and protected-screen wait options to Computer Use. All 32 lockfile entries resolve to 0.7.60, with the same third-party package versions. The desktop diagnostics now report 0.7.60.

Chromium reproduced a solid outline on both the Library scroll region and the dialog on main. The base `:focus-visible` rule styled every focus target, and the Library also styled every `[tabindex]` descendant. The scroll region now uses a single edge with the existing Jini theme tokens and keeps its keyboard scroll stop. Dialog focus can land on the container, while the outline stays on the controls. The renderer regression verifies keyboard focus, both container outlines, both control outlines, and the Library edge under forced colours. The existing theme-role check verifies the shared tokens.

## Jini follow-up candidates

- The new scrollable approval `detail` in `@jini-ai/chat` can take over local long-form review presentation. A migration needs to preserve the exact reviewed body, attachments and one-time approval binding. [Release comparison](https://github.com/AINSEP/Jini/compare/10c1450c0b07abe3252216bbf9c6be55395734ae...cf45b0b7bd7007af4524fb87c4fcfcadd4eca3cc)
- `createComputerUseService` now accepts a chat-run lifetime. That is a candidate for replacing part of the local session coordination once grants, restricted apps, stop controls, audit, clipboard approvals and protected-screen handoff have equivalent coverage. [Computer Use documentation](https://github.com/AINSEP/Jini/blob/cf45b0b7bd7007af4524fb87c4fcfcadd4eca3cc/packages/computer-use/README.md)
- Jini’s Gmail plugin expands full-body review. The app’s Library attachment flow and sharing checks still need parity before replacing the local Gmail integration. [Gmail documentation](https://github.com/AINSEP/Jini/blob/cf45b0b7bd7007af4524fb87c4fcfcadd4eca3cc/packages/agent-plugins/gmail/README.md)

## Cloud checks on `2f21e341`

| Pull request CI step | Result |
| --- | --- |
| Checkout and Node setup | Pass locally using the verified base and Node 24 |
| Headless system dependency install | Fail in Cloud because privileged apt is unavailable |
| Enable pinned pnpm and locate store | Pass with Corepack and pnpm 10.33.2 |
| GitHub Actions cache | Hosted step skipped on the draft |
| Frozen workspace install | Pass |
| CI workflow guard | Pass |
| React hook comparison | Pass with zero new findings |
| Gates | Pass |
| Guard fixtures | Pass |
| Pinned Playwright Chromium install in both jobs | Fail in Cloud because the download returned HTTP 403 |
| FFmpeg install | Fail in Cloud because sudo is unavailable. Installed FFmpeg was available for the tests |
| Full test suite | Pass, 1,998 tests using installed Chromium. The retry limited the local executable override to the renderer fixtures that require it |
| Xvfb tool coverage command | Fail in Cloud because `xvfb-run` is unavailable |
| Headless tool coverage retry | Pass, 185 tests and 563 executable tools covered, with zero gate failures |
| Upload tool coverage diagnostics | Hosted step skipped on the draft. The local coverage report and diagnostics were generated |

The pre-push checks, tsrs and per-package Oxlint passed. The first browser fallback loaded Playwright too early for its lazy-loading fixture. The scoped fallback passed that fixture and the full rerun. The focus and theme-role regressions passed separately on 0.7.60. GitHub skips the hosted PR jobs while the PR is a draft.
