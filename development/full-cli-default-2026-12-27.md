# Full CLI access on by default (2026-12-27)

Full CLI access is on for every agent run and off in AI test and eval runs. A saved switch is still honoured.

Ran in a Linux cloud session, Node 24:

- `pnpm run check:quick`: passed.
- `desktop-agent-turn-policy.test.ts`, `app-data-ipc.test.ts`, `engine-policy.test.ts`, `ChatBehaviorSettings.test.tsx`: passed.

Not run: full gates and the full test suite (left to CI), and a run with a real engine login.
