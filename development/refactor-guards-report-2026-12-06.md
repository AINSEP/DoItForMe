# R0b guard coverage and ratchets

Root `gates` now runs the guard after desktop typecheck/build so the linter can resolve workspace declaration files and feature package conformance can see built entries. The original desktop and previously linted package limits remain hard errors. New measurements, renderer effects, CSS and i18n coverage, hook injection, ownership, unresolved edges and runtime/type-cycle findings use a common exact ratchet. Freeze and lost rationale are hard checks. File size above 500 lines is reported only. Blanket arity enforcement was deferred.

The [guard runbook](quality/guards.md) lists the exact scanner scopes, approved plugin edge treatment, feature exports, manifest/bind convention, hard versus ratcheted rules and the Cloud adoption sequence. It uses the composition manifest from the revised R1b brief and leaves the later pnpm migration to R0c. No app feature, Jini package or frozen source file changed.

| Evidence | Status |
| --- | --- |
| Initial source ref | `54f30325068d0ac09dfc5d3582ff1889e9add6b9`, the post-R0a merge containing `d5149dfa71dab6af7a46038202154907ef5bde67`. Later branch advances seen during the job were documentation-only. |
| Counts visible in source | 97 file keys in the legacy renderer-effect allowance, 13 frozen files, two exact CSS palette exceptions and zero feature workspaces at adoption. These are inventory counts, not scanner results. |
| Current finding and size counts | Pending Cloud capture. No baseline JSON was fabricated or regenerated on the Mac. Cloud must report per-rule findings, graph statistics, catalog counts and files over 500 lines. |
| First trusted base | The separately reviewed Cloud adoption commit that contains the captured allowance. Later runs must use a trusted integration ref with full history. |
| Cloud negatives | Pending. The explicit fixture command covers a forbidden type-only alias edge, missing bind, runtime/type cycle separation, exact rename versus unauthorized movement, increased debt, package CSS virtual blocks and effects in legacy feature TSX. |

## Local run

Read-only source review and `node --check` passed on all 19 touched JavaScript/ESM and declaration files. Existing `node_modules` was left in place. `npm install --package-lock-only --ignore-scripts --no-audit --no-fund` updated the workspace lockfile using a disposable npm cache. No local guard execution, gates, typecheck, lint, build, suites, evals, journeys, browser hand-checks or browser downloads. No push.
