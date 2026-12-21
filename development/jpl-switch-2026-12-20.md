# DIFM private lessons tracker migration · 2026-12-20

Agent instructions now point to the private lessons tracker (agents on the owner’s machine have its path). The repository’s to-do list is a three-line pointer.

The migration added 31 bugs, 13 to-dos, 31 notes, six learnings and one agent mistake. It confirmed 144 existing to-do records, 114 ledger notes, 122 gap records and 19 additional matches before filing new entries. The older imports include historical records whose status still needs reconciliation with later implementation reports.

Eight imported private or untracked documents moved into the private archive. The live ledger and gap log stay available to their writers and now direct new entries to the tracker. Existing historical reports and verification fixtures remain available.

Verification covered JPL columns, source-row matching, tracker searches, temporary database validation and Git diff review. The tool-coverage test uses its to-do reference as a string fixture. The guard validates the string format without opening the Markdown file. No package checks or test suites ran.

Git could stage the linked worktree edits. The escalation service rejected both requests to run `git rm` on the four migrated tracked stores, so those files are still present.
