# evals

`pnpm run evals --engine opencode --suite nav-matrix` runs the Codex variants of the navigation cases through OpenCode with the Codex time budgets. Use a configured OpenCode provider model. Set `DIFM_EVAL_MODEL` to an exact model id from the engine's model list (for OpenCode, `provider/model`). A run with no usable model selection stops at its first case on that engine. The `ainsep` and `demo` suites require Claude Code or Codex for per-run browser isolation.

All hand-check and chat-test scripts MUST use `evals/lib/chat-check.mjs`.
No ad-hoc scratch scripts, no sleep loops, no waiting on process exit.
It owns approval-card clicks, per-turn timeouts, a hard watchdog and a browser shutdown that really exits.
Prove it works with `node evals/lib/chat-check.selftest.mjs` (no engine needed).
Use ports other than 5176 and a throwaway data folder.

In a scenario, add `"referenceDocument": "Exact document title"` to a chat turn to paste the matching Office document's `DOC:` reference into that message. Use this on each turn that needs access to the document.

`--suite harness` holds cases that check the runner's own grading. `owner-setup-overdue` delays a fake owner step past its limit, so its expected result is `setup-failed` (never counted as an assistant failure) and the run exits nonzero.

## Batch sessions

Run AI and stress evals in Codex Cloud or in an explicitly dispatched CI
workflow. The owner or coordinator requests each run. Pushes never start AI evals.

The default is a batch of 20 compatible cases in one host, browser context,
window and warm runtime. `--batch-size N` accepts integers from 15 to 30, with a
smaller final batch per launch profile. Cases keep their original multi-turn
prompts and tool checkpoints. Engines and special launches (including fake clocks,
reminder receivers, Calendar capture, Calendar-disabled comparisons and browser
fixtures) get compatible batches. `--suite demo` uses the same batching and reset.
`--case id,id`, `--page`, `--suite`, `--quick`, `--stress` and `--holdout` select cases.

Use `--fresh-per-case` for debugging with a disposable profile and window per case.
The older `--shared-data` flag still selects the default. `--new-window-per-case`
is an alias for `--fresh-per-case`. The runner is headless by default. For a
headed run, `--keep-open` waits for Enter or 60 seconds before moving on.

The eval-only host restores the profile to its run baseline between cases.
It resets tasks and schedules, memory, Docs and Office files, Library records
and blobs, action items and reviews, plugin enablement, chats and drafts,
pending approvals, goals, Trash, Calendar records, and fixture state. Shared
synthetic fixture data comes back from the baseline for the next case. The
renderer clears its workspace storage in the same window. Reset uses private
host commands and bridge calls. After reset, the runner checks for leftover
records, files, plugin state or live work and records the differences. A failed
check or host/page crash starts a fresh session for the next case. The result
records the batch, position, session number and reset status per attempt.

For credential-free cloud runs, set `JINI_EXTERNAL_DRIVER=1` and follow the
[Codex Cloud setup](../development/codex-cloud.md). Cases that require a second
CLI engine or separate CLI judge report that they are unrunnable in this mode.
The `--cloud-fixture` option records scripted demo harness evidence.

Reports in `development/evals` are public. They, `attempts.json`, `result.json`
and `browser-records.json` leave out replies, approval card text and browser form
values, name harness files by their place in the run folder, and redact secrets,
personal data and paths in error and check text. Traces in the run folder are not
reduced, so do not publish them.
