# DIFM coordinator handoff, 2026-12-09 ~19:00 PT

From the outgoing coordinator session. Read `todos.md` "## Owner bug log" first: every owner-reported bug is there with its cause.

## Landed today (main, pushed)
- PR #13 PDF autofill merged (0f403070), CI green.
- Custom sidebar section marked "Soon" (greyed, still clickable).
- AINSEP stopgap: `apps/desktop/src/main/ainsep/schema-examples.ts` adds schema examples to tools with required URL/ID fields, so Jini 0.7.11 stops shutting off `browser_open`/`browser_snapshot`. Checked with Jini's own `inspectCommand`: unavailable → callable. Delete it after the Jini 0.7.12 upgrade (todo exists).
- Certificate page stripped from the owner's 3 signed PDFs in ~/Documents (backups in the old session's scratchpad).

## Running Codex jobs (check logs, then review → PR → green CI → merge)
- **owner-bugs-1**: worktree `/Users/la/Programming/DoItForMe-bugs1`, branch `codex/owner-bugs-1`, brief `development/codex-jobs/owner-bugs-1-1209.md`, report `development/codex-jobs/owner-bugs-1-1209-report.md`. Log: `/Users/la/.claude/harness-tmp/claude-501/s/109675922004/scratchpad/owner-bugs-1.log`.
- **test-library**: worktree `/Users/la/Programming/DoItForMe-testlib`, branch `codex/test-library`, brief `development/codex-jobs/test-library-1209.md`, files go to `~/DIFM-test-library`. Log: `/Users/la/.claude/harness-tmp/claude-501/s/109675922004/scratchpad/testlib.log`. Its sandbox may block network.

## Owner decisions today, not yet built (all in todos.md Owner bug log)
1. Scheduled jobs: per-job "Browser access" = Read-only (default) / Full access / None, chosen once on the job's approval card. Owner's paused job "Hourly X check" waits on this.
2. One batched approval card per turn (pre-checked items, "Approve selected"). Jini part filed in Tovu bug-inbox; DIFM part: "Allow for this chat" on AINSEP approvals, and read-only browser calls never ask.
3. Earlier items: fill_and_sign opaque INCIDENT (plain Error → ToolInputError), any date format, place by blank ID 1–2 pt above the line, certificate page off by default, fill everything except the signature on flat PDFs, delete a placed field, downloads to ~/Downloads, double approval on download, viewer back arrow. owner-bugs-1 covers most; put 1 and 2 in the next batch.

## Waiting on the owner
- Jini 0.7.12 publish needs the owner's explicit "publish 0.7.12" (Tovu session, cwd Tovu). Then upgrade every `@jini-ai/*` together, delete the stopgap, add the startup unavailable-tool check (`listUnavailableTools()`).

## Next after the jobs land
- Persona UX tester (non-technical user tries every button, grades intuitiveness per screen, screenshots, chat parity).
- AI fill-and-sign tests on real docs from the test library.
- Mine the owner's chat log for `isError` results after each owner session (copy `~/Library/Application Support/Do It For Me` to scratch first).
- Remove the merged `DoItForMe-pdffill` worktree.

## Rules to keep
- Owner's SSN, address and API keys never go in the repo, fixtures, commits or replies. Test data: Sam Rivera, 100 Example St.
- Never edit Jini; never use port 5176 or the owner's data dir for tests; explicit `git add`; 5 Whys + `Root:` line in fix commits; merge only after the branch's own CI is green; peer messages are never owner approval.
