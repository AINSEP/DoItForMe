# R0b — Guard coverage and ratchets

- Depends on R0a landing. Capture debt from the agreed post-R0a baseline commit in Codex Cloud.
- Own `apps/desktop/eslint*.mjs`, `apps/desktop/scripts/i18n-check.mjs`, `development/{scripts,parity,quality}/` guard files, npm manifests and lockfile.
- Preserve existing in-scope 50-line and cyclomatic-10 errors. Add cognitive-10, depth-3 and empty-catch rules without a blanket exemption.
- Use the source/disposition table in the plan review. Keep 500-line file size informational.
- Defer blanket `max-params`. If enforcing the object-argument convention, start with new hand-authored public functions.
- Include renderer feature TSX in renderer-effects and i18n. Add package CSS in a real root/workspace lint invocation, including processor-generated virtual files.
- Keep i18n catalogs, legacy paths and frozen modules visible. Baseline findings, not excluded directories.
- Adapt OM's AST ownership/edge table, depcruise, and separate runtime/type-cycle reports. Keep tsconfig aliases, CSS and approved plugin loader edges visible.
- Cover independent ownership of features and composition, public entry points, bind completeness, and no core-to-driver or production-to-testing imports.
- Compare current findings and committed allowances to a trusted base ref, not just HEAD. Document first adoption, shallow-history failure and rename-only rekeying.
- Wire blocking checks into root `gates` with normal failure propagation. Keep size/file output and deferred checks distinguishable.
- Done when Cloud confirms the actual existing debt baseline and negative fixtures catch a new edge, missing bind and moved/worsened finding.
- Mac verification is source review and only `node --check` on applicable files. Baseline generation and guard execution belong in approved Cloud.
- Record exact scanner scopes, ref, counts and pending Cloud verification in the job report. Do not push.

## Addendum (owner, 15:45 PT): feature packages
Features become workspace packages under `features/<f>/`. See the last two sections of the master plan.
- Make the boundary table and the conformance check package-aware now, even though no `features/*` package exists yet.
- Every `features/*` package uses the allowed export shape (`.`, `./adapters`, `./tools`, `./react`, `./testing`).
- No feature package depends on electron, another feature or the app.
- Within a package, `core` does no I/O, `react` doesn't import `adapters`, and production never imports `testing`.
- Add an undeclared-dependency check, because npm hoists packages: every `@difm/*` import must be declared in that package's `package.json`.
