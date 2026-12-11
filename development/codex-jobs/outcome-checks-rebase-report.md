# PR #35 rebase verification

- Rebased `codex/outcome-checks` onto `f1ae2b0417834d5cbcc72035494fc12bdd5eeb31`. Kept main’s local Calendar event IDs and the branch’s Files PDF viewer, choice card, and outcome grading. Restored the assistant-navigation rationale in `evals/lib/ends-on.mjs`.
- Updated the CI inventory and coverage for the 31st demo case and `assistant_ask_choice`. Static validation loaded 742 scenario definitions, selected 31 unique demo cases, and matched 86 capability claims. The route parity inventory found zero classification errors across 720 entries.
- Source imports, changed JavaScript syntax, transport contracts, feature conformance, and the source-backed startup tool budget passed. The rationale, error, and storage ratchets passed against the rebased main SHA. The error baseline remained unchanged at 176 catch-use, 12 specific-copy, and 47 catch-reporter-copy findings. The temporary SQLite schemas live in the eval fixtures directory and add no production storage debt.
- `pnpm run check:quick` passed lint and failed typechecking against stale workspace declarations, including missing `BrowserAccess` from the cached contracts package. The source-backed type probe reported zero diagnostics in changed TypeScript files. The local playbook gate also stopped during fixture setup on cached workspace dependencies.
- Used existing ignored Learning artifacts from an identical source tree to check package conformance. No local builds, automated test suites, evals, or journeys ran. The checks used no owner app data or app port.

## Choice card in CI

The first CI run passed `gates` and `test`. Synthetic tool coverage called `assistant_ask_choice` and timed out waiting for the card. The tool was advertised and the call stayed open waiting for an answer. Its form traveled through Jini’s MCP-UI bridge, which the desktop chat delegated to its run projection. The projection recognized credential resources only, so it dropped the choice form before it could reach the live chat. Existing unit coverage intercepted the resource at the tool executor and never crossed the chat projection.

**Root and layer** The app’s chat run projection did not handle the choice-card resource emitted by its newly registered tool. It now correlates the card with the tool call, projects the form and outcome into chat, and tells the idle watchdog when the user is answering. An in-memory source probe confirmed the form, answer, saved outcome, and pending-state reset through the app projection.
