# Renderer UI guards — 2026-12-08

- Branch `codex/rf-ui-guards` started at `dac2d60c34d8b7249b0f530e6f1ccb0d8dff0cdd`.
- Trusted gate base `542a429859d44b80229a9b0820f9c331cae8f2be`.
- Verified implementation `69dfdc913190a81fd194f93acdf31b51b00cef1a`. The report-only commit follows it.

The four UI checks already ran in the trusted gate. This change keeps their exact-site ratchet and adds coverage for icon components and empty names, hidden or nested dialog X controls, visible MIME values, and literal RGB/HSL colors in TSX and CSS. The rules cover in-process plugin renderer sources and have passing and failing fixtures. The fixture also checks that adding debt or retaining stale debt fails. All 13 frozen canvas files are excluded from the UI rules and remain byte-identical to their adoption revision. Other guards still check them.

| Finding | Trusted before | After |
| --- | ---: | ---: |
| Icon-only button without a translated name or tooltip | 1 | 1 |
| Dialog without a statically verified visible X | 1 | 0 |
| Raw MIME in visible copy | 0 | 0 |
| Hard-coded hex, RGB or HSL color | 37 hex, RGB/HSL previously unchecked | 14 hex, 0 RGB/HSL |
| Existing font-token checks (unchanged) | 4 | 4 |
| All general guard findings | 413 | 389 |

The dock's existing translated X is now passed as JSX to the chat history header. It still closes the panel and restores focus to its trigger. No control behavior or registry/parity mapping changed. Editor chrome uses theme-backed/system-color fallbacks in place of 23 hex values. Seven literal RGB fallbacks found in the original Sortable Nav CSS were removed before adopting RGB/HSL enforcement, so none required an allowance.

The remaining color findings are 12 authored document swatches and 2 paper-preview colors. The existing Word Processor Page view toggle still has an English-only tooltip and accessible label. Its presentation state is local and has no equivalent registry command, so it was left unchanged under the parity requirement. The four pre-existing font rows were outside this brief. No Jini changes are needed.

## Verification

- `pnpm install --frozen-lockfile` with Node 24.22.3 and pnpm 10.33.2 passed.
- `DIFM_GUARD_BASE=542a429859d44b80229a9b0820f9c331cae8f2be pnpm run gates` passed before and after. General guard output went from 413 to 389. Route/IPC parity passed with 0 classification errors. Error and storage ratchets were unchanged at 304 and 108 findings, respectively.
- `pnpm run guards:fixtures` passed before and after. The final run confirmed UI names, visible dialog X controls, friendly MIME labels, theme colors, exclusions, and shrink-only debt.
- `pnpm run guards:prepare` with the trusted base and a final targeted stale-row check reduced the existing snapshot. An identity comparison against the trusted snapshot confirmed 24 removals, no additions, and no raised ceilings. No baseline was recaptured.
- `git diff --check` passed. None of the frozen canvas files, Jini packages, or the parity manifest changed. No demo-script cases, evals, journeys, headed runs, or Mac runs were performed.
