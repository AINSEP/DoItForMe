# Verify the owner-request audit (branch codex/request-audit)

Start from `codex/request-audit`, cut from `codex/refactor` at `d27f3d41`. This is a read-and-report job: don't change any app code.

**Why:** the owner worries that agents dropped their requests. `development/owner-request-audit-pass1-2026-12-08.md` has 4 tables, about 180 requests, from a quick Sonnet pass. Its verdicts are not reliable. It called the in-page top bar LOST, but `PageBar` is on refactor.

**Do:**
1. Verify these rows against the CODE on this branch, not against commit messages or todo ticks:
   - every row marked PARTIAL, LOST, TRACKED-OPEN or IN-PROGRESS;
   - every DONE row whose evidence is only a commit message or a todo line.
   Where a check is cheap, run it in browser mode with the bundled Chromium, and for AI-facing features ask the in-app AI in chat (iron rule). Look at the other remote branches too (`git branch -r`), so work that sits on an unmerged branch gets "on branch X, unmerged".
2. Give each row a final verdict:
   - DONE (file:line);
   - DONE-UNMERGED (branch);
   - PARTIAL (what's missing, specifically);
   - NOT-DONE;
   - OBSOLETE (which later decision replaced it).
3. Write `development/owner-request-audit-final-2026-12-08.md` with:
   - (a) counts;
   - (b) a "Still owed to the owner" list: NOT-DONE and PARTIAL, highest user impact first, one line each with a suggested job size S/M/L;
   - (c) stale todo lines: items marked open that are really done, and items marked done that aren't;
   - (d) the full corrected table.
4. Never copy personal details into the files.

Run only the gates. Don't run the test suites. Push only codex/request-audit.
