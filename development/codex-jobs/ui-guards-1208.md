# UI gate guards, branch codex/rf-ui-guards

Promised Dec 4 and never built. Add four static guards to `pnpm run gates`, in the style of the existing shrink-only guards (baseline of current violations; the count may only go down):
1. An icon-only button with no tooltip or accessible label (the owner wants icon buttons with translated tooltips).
2. A dialog or modal with no visible close (X) control.
3. Raw MIME type text shown to users (for example `application/vnd.openxmlformats…`, `text/plain`) instead of a friendly file-kind label.
4. Hard-coded colors (hex, rgb or hsl literals) in renderer TSX/CSS outside the theme token files.

Each guard needs positive and negative fixtures in `guards:fixtures`. Fix the easy current violations (the count must go down); baseline the rest, with counts in the report. Exclude the 13 frozen canvas files.

Report: `development/ui-guards-report-2026-12-08.md`.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=542a429859d44b80229a9b0820f9c331cae8f2be pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only your own branch. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
