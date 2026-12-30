# DIFM demo reliability: every tool, its tests, and the gaps (READ-ONLY report), 2026-12-08

**Why:** the owner demos DIFM in job interviews, and demos keep failing. The calendar failed in front of an interviewer. Nothing a demo touches may fail. This job copies the audit Open Marketing ran on 2026-12-08. It is **read-only**: no product code, no builds, no servers, no browsers, and no model, eval, journey or test runs.

Read `AGENTS.md`, `development/refactor-finish-plan-2026-12-07.md` §3 and Appendix C (page and control parity index), `development/parity/route-tool-parity.json`, `evals/run.mjs`, `evals/scenarios/*.json`, `journeys/sections.mjs` and the `development/*report*` files from 2026-12-04 to 2026-12-07 that mention failures.

**Base:** `codex/refactor` tip. Write **only** `development/demo-audit-2026-12-08.md` (at most 300 lines) and push it to `codex/refactor`.

## Sections

1. **Tool inventory.** List every tool the in-app assistant can call:
   - the command registry (visible and bridge IDs);
   - the MCP/native tools;
   - the Jini page and navigation tools DIFM exposes;
   - every bundled agent plugin under `plugins/agent/*`.

   Give one row per tool: name | what it does in plain words | policy (read / write / send / delete / spend) | unit test (file) | journey section | eval case ID(s) | static red flags. Red flags are: no handler, schema mismatch, a description that would mislead the AI, not findable through the meta-tool search, a duplicate of another tool, or only reachable when an optional plugin is installed. A grouped table is fine where a family (`deck.*`, `pdf.*`) shares the same evidence.

   Totals: the number of tools, tools with no test at all, tools with only a unit test, and tools that no eval or journey reaches.
2. **Capability gaps.** Things a user would ask DIFM to do that no tool does, or does only half-way. Sources:
   - the 35 live parity gaps;
   - the plan's Appendix C "unproved" column;
   - open DIFM bugs in the private lessons tracker (agents on the owner’s machine have its path);
   - the iron rule: every page control has a matching command.

   Give one row each: gap | example request | what happens today | smallest fix (Jini first: read the Jini capability index and the installed `@jini-ai/*` packages, read-only) | demo risk high/med/low.
3. **Demo script.** The owner's likely demo flows, at least these:
   - add, move and remove a calendar event;
   - create and complete a to-do;
   - write and export a doc;
   - put a signature field on a PDF and sign;
   - inbox and action items;
   - slides;
   - a sheet total;
   - Files find, move and rename;
   - stickies;
   - a reminder or schedule;
   - memory;
   - an AINSEP-in-Chrome browse;
   - "what's on my plate today".

   For each flow, give: the exact chat prompt a demo would use | the commands it needs | the existing eval case IDs that cover it (from `demo-*.json`, `calendar*.json` and the rest) | whether those cases assert stored state (DB rows / `command_operations`) or only the AI's wording | the gap.
4. **Top 15 demo risks.** Rank the tools or flows most likely to fail in front of an interviewer, with one line of evidence each (file:line, report path, or todo).
5. **Next jobs.** Propose:
   - the scenario-writing job (cases that assert page and DB state, never AI wording; a known bug is marked `knownRed` with its todo);
   - a catalog-led coverage gate that fails when a tool has no behaviour test, with an allowlist that can only shrink.

   Give the scope and size of each. Their write scopes must not overlap the refactor-finish jobs, so use new files such as `evals/scenarios/demo-script-*.json`.

When done, push the report. If Codex credits run low, push what you have, with a line saying where you stopped.
