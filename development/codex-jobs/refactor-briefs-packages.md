# Job: revise the Wave 1–2 refactor briefs for feature packages (docs only)

Expose plugins and tools without caller, agent, child, surface, tier or role filters or allowlists. Features default on. Require approval cards before spending, posting or publishing, sending, and deleting. Obtain consent before tracking or telemetry. Keep owner-route authentication, credential isolation from agent child processes, path-traversal protections, SSRF protections, and redaction. Record other safeguards as OWNER-DECIDE and preserve them until the owner rules.

The owner decided (2026-12-06, 15:45 PT) that each feature is its own workspace package, not a folder in the app.

## Read
- `development/refactor-master-plan-2026-12-06.md`, especially the last two sections: "Owner decision" and "Second opinion: Gemini…".
- `development/gemini-feature-packages-2026-12-06.md`.
- `development/refactor-plan-review-2026-12-06.md`: your own review, including the slice map and risks.
- The current briefs: `development/codex-jobs/refactor-{contracts,composition,commands,library-media,chat,secrets-vault,messaging-notify,tasks,notes-office,documents,views-design,extensions,admin}.md`.
- Precedent: Open Marketing `features/campaigns/package.json`, and how `/Users/la/Programming/Open-Marketing` wires feature packages into its apps (Vite resolution, tsconfig, build). Read only.
- How DIFM's existing `packages/*` resolve today in Vite, Electron main, the web host and the packaged build.

## Do
1. Rewrite each listed brief in place for the package shape:
   - `features/<f>/` as `@difm/<f>`, with the five allowed exports and a live-source condition (`@difm/source`).
   - Transport-agnostic procedures, mounted by the app on IPC and HTTP.
   - `composition/slices/<f>.ts` and `bridges/`.
   - A contract suite in `./testing`.
   - Contributions for admin and extensions.
   - Absorb the overlapping `packages/*` where the plan says so.
   - Keep each brief at 10–25 lines.
2. **R1a** also creates `packages/contracts` (`@difm/contracts`, pure). **The library-media pilot** also sets up the shared feature-package template: `tsconfig.base` and project references, Vite, tsx and electron-builder resolution, the conformance check, and a scaffolder script.
3. Add `development/refactor-package-setup-2026-12-06.md`: the exact package.json, tsconfig and Vite/electron-builder settings for one feature package, and the risks for the packaged build.
4. Update the dispatch order table in the review if the package shape changes it.

## Rules
- Docs only. Don't move code.
- Keep the freeze list, the owner rules and "hooks as props" (no hooks Provider).
- Stay on npm (no pnpm).
- No local checks. Commit with explicit `git add`. Don't push.
