# Readable URLs: slugs instead of UUIDs, branch codex/readable-slugs

Start from `codex/readable-slugs`, cut from `codex/refactor` at `d27f3d41`.

**Owner request (Dec 2, asked again Dec 8):** URLs like `#/slides/22000000-0000-4000-8000-000000000001` are horrific. Every routed record gets a readable slug, for example `#/slides/q3-launch-deck`. It's not only slides.

**Do:**
1. **Inventory.** List every route that puts a record ID in the URL: slides, docs, sheets, PDFs, design boards, views, custom pages, tasks (`?task=`), stickies, folders (`?folder=`, `item=library:<id>`), Library and Media items, memory, schedules, chats, plugins, and any others. Put the full list in the report.
2. **Data.** Add a `slug` column with a unique index (per type, or per parent where names repeat, e.g. inside a folder) through a forward migration. Backfill from the title: lowercase ASCII words joined by dashes. Add `-2`, `-3` on collisions. When there is no title, fall back to a short type-based name such as `untitled-deck-2`.
   - On rename, update the slug and keep the old one as an alias that redirects.
   - Blank-DB rule: any shipped `*.blank.sqlite` gets the schema change and no rows.
3. **Routes.** Routes use the slug. Old UUID URLs and `difm://` deep links still resolve and `replaceState` to the slug URL. Query params that name records (`task=`, `folder=`, `item=`) use slugs too.
4. **AI (iron rule).** Every open/navigate/context tool accepts a slug or an ID, and context and read tools return both. Update tool descriptions and the parity entries. Ask the in-app AI in chat to "open the Q3 launch deck" and to "open slides/q3-launch-deck", and confirm both work.
5. **Evals and fixtures.** Update demo and journey URL checks that assert UUID URLs, but keep their outcome strength: the check must still prove it's the exact record, by resolving the slug to its ID in SQL.
6. **Out of scope:** dropping the `#` (history routing plus the Electron custom protocol). Note it as a follow-up.

Check by hand in browser mode: open each routed type from the UI, from chat, from an old UUID link and after a rename, and put screenshots of the URL bar in the report.

Gates, guards:fixtures and `pnpm test` must pass, with regression tests for slug generation, collisions, rename aliases and UUID redirects. Tool coverage must stay at 0 grandfathered. Report: `development/readable-slugs-report-2026-12-08.md`.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=d27f3d41 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/readable-slugs. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
