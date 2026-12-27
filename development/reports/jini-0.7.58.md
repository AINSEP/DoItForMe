# Jini 0.7.58 upgrade verification

Compared the published packages and the app at `origin/main` (`35f59a63`). The upgrade and the full list of new third-party lockfile versions are in [draft PR #372](https://github.com/AINSEP/DoItForMe/pull/372).

## Saved-document blocker

A 0.7.57 editor saved a synthetic document ending in `<pre><code>…</code></pre>`. Reopening it with 0.7.57 emitted no edit. Reopening it with 0.7.58 emitted an edit that appended `<p></p>`. In `features/views-design/src/react/views/EmbeddedEditor.tsx`, the change callback marks the document dirty, and the save-on-leave hook writes dirty documents on tab close. Submitting the emitted HTML through the regular editor save path in a disposable database preserved the extra paragraph as revision 4 of the document. The upgrade is blocked pending a Jini editor fix.

The startup schema change found in SQLite traces is additive. The provider creates nullable token, child-thread and machine-load columns where needed. Existing rows in the synthetic 0.7.57 trace survived reopen under 0.7.58. The app leaves Jini's new agent-memory migration and run-pruning APIs unbound.

## Verification

| Check | Result |
| --- | --- |
| Checkout, Node 24.22.3, pinned pnpm 10.33.2 and frozen install | Pass locally. The global Corepack shim hit a permissions error, so checks used a workspace-local pnpm. |
| Required Linux libraries and FFmpeg apt step | Failed for lack of privileged apt access. Installed FFmpeg 7.1.5 was used. |
| Pinned Playwright Chromium install | Failed with HTTP 403 from the cloud network policy. Browser reruns used installed Chromium 156. |
| CI workflow guard, React hook findings, gates, guard fixtures and quick check | Passed. The first gates run failed in the desktop and web builds before the required editor peers were installed. |
| Tool coverage | The workflow wrapper failed because Xvfb is unavailable. The first headless build failed on the editor peers. Passed headlessly with Chromium 156 on the web build. All 562 executable tools covered, zero failures. |
| Full suite | Failed with 1,984 passed and four failing editor assertions. All 13 tests in the affected file passed on main. |
| Focused computer use, trace, approval, tab sharing and send-card tests | 80 passed. Computer control clicks Open, hands off for Sign in and Log in, and refuses Delete, Pay and Send before dispatch. |

The initial full suite had 43 failures. Missing editor peers caused 27, the Chromium install issue caused 14, the upstream chat-label change caused one, and a Telegram audio request caused one. The audio test passed in isolation on both revisions and in the full fallback rerun. The remaining failures cover image insertion, two image reads after controls unmount, and reopening styled HTML. The premature editor callback explains all four.

GitHub cache and artifact upload are runner steps. The PR is draft, so GitHub's CI jobs skip it.
