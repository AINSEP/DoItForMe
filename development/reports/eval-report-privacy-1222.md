# Private text out of evaluation reports

The harness wrote replies, approval card text, failure detail, browser form records,
raw errors and argument values into `development/evals`, which is public.

## Verification (no AI evaluation, chat, account or key was used)

| Check | Result |
| --- | --- |
| `evals/**/*.test.mjs` on main before the change | 84 passed |
| `evals/**/*.test.mjs` after | 91 passed |
| New privacy report test against main's source | failed, as expected (`email survived`) |
| The two touched desktop test files | 14 passed; calendar file 9 passed in Berlin and in Los Angeles |
| `pnpm check:quick` | passed |
| `check-guards.mjs` with `DIFM_GUARD_BASE` at `0012cd5a` | passed (needed full history and the web build) |
| Full `pnpm test`, `pnpm run gates` | not run here; left to CI |

## Limits

- Pattern redaction cannot recognise an arbitrary private value, such as a name,
  inside check detail or fixture evidence. Fields that carry one by design are dropped.
- Error and check text loses every absolute path, not only home paths, and opaque
  runs of 32 or more characters. `@jini-ai/core` exports no narrower rule.
- Local traces and `chat-check.mjs` output are unchanged.

One stale entry was removed from `development/quality/error-baseline.json`: the
violation it allowed in `evals/lib/checks.mjs` no longer exists.
