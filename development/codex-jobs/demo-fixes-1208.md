# Fix the real demo failures, branch codex/demo-fixes-1208

Start from `codex/demo-fixes-1208`, cut from `codex/refactor` at `70849242`. Read `development/headed-demo-run-report-2026-12-08.md` first. The per-case evidence is in `development/evals/2026-12-08-demo-core.md` and `.json`: every check line, tool call, URL and approval.

**Scope:** the cases in section C, in this order, and then section B. Leave section A alone, because codex/evals-one-window owns the calendar and docs setup and the chrome cases need a real Chrome.

1. **inbox x3:** no approval card is shown for Action Items decide/review. Trace the path: the AI calls actionItems.decide or actionItems.review, an approval card should appear, then chat.answerApproval runs. Find where it breaks: the tool doesn't request approval, the card never renders, or the AI goes around it. Fix it in core or the plugin, never in Jini.
2. **docs-pending-decline:** an export ran after the user declined. Fix the approval boundary so a declined or pending doc can't export.
3. **stickies.pin returns invalid:** check its input schema against what the AI sends, using the evidence JSON. Fix the schema, the tool description, or ID resolution.
4. **pdf.open fails:** read the error from the evidence and fix it.
5. **slides:** the run ends on the library documents tab instead of the deck. Fix the routing or the slides open/navigation tool.
6. **sheet-dock:** the xlsx fixture times out in dock mode, while main passes.
7. **memory-accept:** in a new chat the AI doesn't call memory.search. Check the tool description and the context the new chat gets.
8. **reminder-retry:** a schedule exists before approval.
9. **Section B, files and todo:** decide for each check whether the named tool really matters. Write the reasoning in the report. Loosen a check only if an equivalent tool gets the same outcome, and never weaken an outcome check.

For each fix, add a deterministic regression test (synthetic engine, as tool-coverage does) that fails before the fix and passes after. Real-engine evals don't run in the cloud, so say which demo cases the owner should rerun on the Mac.

Gates, guards:fixtures and `pnpm test` must pass, and tool coverage must stay at 0 grandfathered. Report: `development/demo-fixes-report-2026-12-08.md`, with a table of case, root cause (file:line), fix and test.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=70849242 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/demo-fixes-1208. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
