# Approval reasons, legacy .doc message, document title (2026-12-21)

Ran locally: `oxlint` on the changed files (clean) and `scripts/check-jini-first-diff.mjs`.
This worktree has no installed dependencies, so `check:quick` (tsrs) did not run; no tests ran locally. CI is the check.

- A review source now reports `declined` or `expired` when it knows; the answer stays a boolean.
  A source that cannot know yields `not-approved`. The operation log and activity status are unchanged
  and still record an expiry as declined.
- Document export contains the body only, so a document whose body omits the title exports without it.
