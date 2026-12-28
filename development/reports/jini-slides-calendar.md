# Slides and calendar swaps, combined

Replaces pull requests #323 and #320. One merge commit each, so either can be reverted alone. Details:
`jini-slides-1223.md` and `jini-calendar-1223.md`.

## Pull request CI steps, run by hand on `49e9b055` (a draft gets no GitHub CI)

Node 24.24.0, pnpm 10.33.2, full history, `DIFM_GUARD_BASE` = `main` at `18b6ab25`.

| Step | Result |
| --- | --- |
| Headless system dependencies, pnpm, frozen install | Pass |
| Workflow continuation check, React hooks | Pass |
| Gates, guard fixtures | Pass |
| Install pinned Chromium | Fail: the download host is refused (HTTP 403). Browser steps used the preinstalled build 1243 under the pinned build's name (1255). |
| Tool coverage | Pass, 566 of 566 executable commands |
| Install FFmpeg | Pass |
| `pnpm test` | Pass, 2054 tests, 0 failures |
| Package smoke (not a pull request step): unpacked build, asar check, boot | Pass |

A first run failed React hooks and gates on a shallow checkout, then tool coverage (three uncovered new commands) and
one slide test (two copies of `@jini-ai/office`). The last two are fixed in `49e9b055`.

Not run: AI evaluation, journeys, real-engine chat, macOS and Windows packaging, real accounts, a click-through of
every control. The Slides and Calendar pages were opened in the built web app with a throwaway profile.
