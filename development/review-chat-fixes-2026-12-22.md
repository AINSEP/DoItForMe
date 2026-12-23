# Four chat fixes, 2026-12-22

## Changes
- A reply stopped at its step limit keeps its partial text, says so and offers Continue.
- Known engine failures have reviewed wording with a next step.
- "Is the leading command the person's own" and "is the whole message their own words" are kept apart.
- Messages held after Stop keep attachments, folders and redaction data.

## Run
- Touched test files: 22 feature tests and 38 desktop tests passed.
- `pnpm run guards:fixtures`: passed.
- `pnpm run guards` (base d9f6faef, after `build:web`): failed on three findings in files this change does not touch:
  `evals/lib/app-session.mjs`, `evals/lib/demo/cloud-engine.mjs`, `features/extensions/src/adapters/skills/inspection.ts`.
- `pnpm run check:quick`: types clean; its guard step reports the two eval findings above.
- Not run: full suites, AI evals, journeys, a browser hand-check.

## Shared package gaps
- Some permission and empty-reply endings carry no error code; the app matches the shared runtime's fixed sentences.
- A queued input does not say which unfinished uploads it owns; the app mirrors the pane's assignment rule.
- An accepted input carries one origin only; the second answer lives in an app-side store.

## Behavior to review
- A draft restored after a reload, and text dropped after a typed command, answer no.
