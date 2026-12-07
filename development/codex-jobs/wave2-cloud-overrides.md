# Wave 2 cloud rules (every slice job)

These rules apply to every Wave 2 slice brief (`refactor-<slice>.md`) run in Codex Cloud. Where a brief's Mac lines differ, these rules win.

1. **Base.** Start from `origin/codex/refactor` at the latest head. Follow AGENTS.md.
2. **Template.** Copy the shared feature template from the library-media pilot exactly, as `development/refactor-library-media-report-2026-12-06.md` describes ("Template for the next nine slices"):
   - `features/<slice>` with its five layer exports;
   - the scaffolder and the conformance gate;
   - staged Electron Builder resolution.
   Don't change the template itself. If it doesn't fit, write the gap in your report.
3. **One registry.** A slice's procedures are its Zod-checked `./tools` command catalog. The app's one dispatcher mounts that catalog on IPC, HTTP and MCP. Never build a second registry. Keep the iron rule: every user-facing control keeps a registry command and a parity entry the AI can use.
4. **R1d.** Route the slice's operations and adapter failures through R1d's reporter. Its page sits inside R1d's page boundary. Shrink the error ratchet for what you touch.
5. **Parallel jobs.** Up to five slice jobs run at once on this branch. Stay inside your slice. Edits to shared files (composition list, App routes, parity JSON, workspaces, lockfile) must be small and append-only.
6. **Gates.**
   - Run `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures`. Both must pass.
   - The ratchets only go down. Never raise an allowance, add an exemption, loosen a guard or edit the 13 frozen files.
   - If debt shrinks, run `pnpm run guards:prepare` with the same base and list the drops.
7. **No test suites, evals or journeys.** A loopback hand-check of the emitted browser host with a disposable profile is fine.
8. **Report.** Write `development/refactor-<slice>-report-2026-12-06.md` with:
   - the files moved;
   - guard and error-ratchet counts before and after;
   - the gate results;
   - the owner's Mac UI and chat checks, with exact prompts.
9. **Push.**
   - Commit in small logical commits.
   - Before pushing, run `git pull --rebase origin codex/refactor` and re-run both gates.
   - Push to `origin codex/refactor`, fast-forward only, never force. If the push races, repeat the rebase.
   - The owner has approved pushes of this branch. This rule overrides any "Do not push" line in a brief.

## Batches (from the briefs' dependency lines)
- **Batch 1:** chat, secrets-vault, notes-office. These provide the Chat, Vault and Office seams, so publish their ports in `@difm/contracts` and list them in the report.
- **Batch 2:** tasks, messaging-notify, extensions, documents. These consume batch 1's seams.
- **Batch 3:** admin, views-design. They come last, because they bind the final Settings, Trash and bridge slots.
