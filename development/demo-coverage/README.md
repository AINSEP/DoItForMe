# Demo command coverage gate

After installing the pinned workspace dependencies with Node 24+, run from a full Git checkout:

```sh
node development/demo-coverage/check.mjs
node development/demo-coverage/check.mjs --fixtures
```

The first command reads source and reports coverage. The second verifies that the negative fixtures are rejected for the expected reasons. Neither command runs the app, an engine, SQL queries, evals, unit tests, browser journeys or a browser. The coordinator owns the root `gates` hook.

## What counts

- The denominator comes from the typed route-parity inventory's command definitions and visibility, with computed browser-fixture, computer, federation, bundled plugin and desktop bridge registrations read from their sources. Renderer-only commands are reported separately. Legacy spellings are normalized using the dispatcher aliases and never add catalog IDs.
- Each ID has a primary exposure profile used for its exception key. Profiles distinguish desktop, eligible page controls, task/phone runs, browser chat, disposable browser fixtures, granted computer sessions, federation and bundled plugins. This isn't a claim about every engine, grant or run-scope combination.
- Exact, time-bounded command or tool receipts count when they require an observed outcome or no matching operation. A positive `IN` needs distinct-command counts proving each member. Group totals that can be satisfied by repeating a single operation don't count. Computer and browser review checks count when they inspect the actual fixture history or approval receipts.
- `fixtures/evidence.json` explicitly links IDs to reviewed assertions where the relationship can't be inferred from a receipt alone. An eval mapping pins a structured outcome check in a named case. A journey or unit mapping pins an actual assertion call in a named step or test. Journey and lower-layer unit outcomes don't establish AI dispatch. Remove or amend a broken mapping when its assertion disappears. If there's no other evidence, the command then has to earn coverage again.
- Prompts, `toolCoverage` intent, skipped cases, replies and model judging don't earn credit. Older spellings that aren't valid dispatcher aliases are listed by exact case and field in `fixtures/historical-refs.json`. The pinned adoption limits those references, which earn no credit and must be removed when the authored references are fixed.
- Open-ended remote tool names are not desktop command IDs. `fixtures/remote-contracts.json` pins representative declared Calendar read tools and their required arguments and handlers, as well as representative AINSEP fixture names. The gate checks source-level advertisement, access classification, approval revision, schema handoff and dispatch anchors without connecting to providers. Remote fixture receipts don't satisfy `tab.*` and the source checks don't replace an end-to-end `integration.call` assertion.

## How to shrink the allowlist

Each entry is an exact `canonical.id@profile` key with an owner, reason, todo and UTC expiry date. The exception stops working on its expiry date. When evidence covers the command, remove the stale row in the same change. New commands need concrete evidence without a new exception.

The initial allowlist blob is pinned in the gate. The gate compares keys and expiry dates against that reviewed snapshot and every committed version in the checkout's reachable history. Removing an exception in a commit therefore retires it even before integration. A replacement key, a reintroduced key, and an expiry extension all fail. No uncommitted file is accepted as a base. The initial gate and its unchanged seed can land together by regular or squash merge. Once adopted, an integrator can additionally use `--base <trusted-ancestor-commit>` to require the approved integration snapshot explicitly. Do not regenerate the pin or the allowlist to make a failing candidate pass.
