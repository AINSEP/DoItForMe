# Cloud guard runbook

The adoption source is `6df266481b0312ff1a37fdefc1eada68ef1a415c`, the commit that resolves the eight original strict complexity violations on the integration branch. Capture findings from that committed tree in approved Cloud. The tooling commit deliberately does not contain a guessed or empty baseline.

## First adoption

1. In a full Cloud checkout of the tooling commit, install using its lockfile. Create a separate detached Cloud worktree at the adoption SHA. In that worktree use its own pinned package manager and lockfile. Run `pnpm install --frozen-lockfile` and then `pnpm --filter difm-desktop run prebuild:main` so type-aware lint can resolve the existing workspace declaration files. Do not modify its tracked source.
2. From the tooling checkout run `pnpm run guards:capture /absolute/path/to/detached-adoption`. The command checks the source SHA and rejects changes or additional in-scope source. It runs the current scanners against the detached checkout, verifies the old hard limits and legacy renderer-effect ceiling, and prints per-rule counts. If a strict check fails, stop and resolve it with the coordinator. Do not put strict failures in the allowance.
3. Review and commit only `development/quality/guard-baseline.json` in a dedicated adoption commit with the counts. Promote that reviewed commit to the trusted integration line. For the first validation use its immutable SHA as `DIFM_GUARD_BASE`. Then run `pnpm run guards:fixtures` and `pnpm run gates` on the authorized Cloud integration checkout. Record output and counts in the job report. Do not override the trust check to get a green run.
4. For subsequent jobs Cloud supplies `DIFM_GUARD_BASE` from trusted integration metadata, never from candidate code or candidate HEAD. A zero before-SHA is only accepted with trusted `DIFM_GUARD_FIRST_COMMIT`, using its parent. Missing or invalid refs, shallow history, non-ancestor refs and an absent base snapshot are errors. Fetch full history and integrate the approved base before retrying.

`pnpm run guards` compares actual findings and the proposed allowance to the committed base allowance. It also requires the working allowance to match actual findings exactly. `pnpm run guards:prepare` can write a smaller or exactly rekeyed snapshot only after the same ceiling and strict checks succeed. Review the resulting allowance diff. A reviewer must not turn a new or higher result into existing debt by editing the candidate JSON.

Rekeying uses only one-to-one Git `R100` mappings. For a move that also needs edits, land a byte-identical rename with its rekey first if the move is valid under the destination rules, then make the edits separately. Copies, edited renames, new offenses moved into an unrelated path and increased measurements do not inherit debt. Directional graph identities carry source and target paths and are remapped at both ends. Frozen canvas sources must remain byte-identical at their original paths. Resolve genuinely necessary scope or policy changes in a separately reviewed guard change, never via an untrusted per-branch bypass.

## What blocks

| Guard | Scope and behavior |
| --- | --- |
| Function metrics | Desktop `src`, TypeScript launch/build scripts and Vite config. JS/TS `src` in packages and features, plus previously linted MJS fixtures. Old 50-line and cyclomatic-10 scopes remain non-ratcheted errors. New scopes and cognitive-10, depth-3 and empty blocks including catches ratchet. An intentional empty block needs an explanation under the ESLint rule. Inline ESLint disable comments do not hide findings from the root ratchet. |
| Renderer effects and UI lint | Type-checked desktop `src/renderer` and `src/features/*/renderer` TS/TSX, and feature package `src/react` TS/TSX via its own TS project. The three existing bridge implementations are exact effect-adapter exceptions. The UI rules also cover package TSX and in-process agent plugin `src/react` TSX. Desktop, feature/package, and in-process plugin renderer CSS go through the root ESLint processor and its virtual `*_styles.js` files. The 13 frozen canvas files are excluded only from the UI rules. The two desktop palette files are exempt from the CSS token rule. |
| I18n | Hardcoded JSX copy in the existing renderer stays strict. Feature TSX and workspace React/JSX get the same copy scanner and a ratchet. Static `t`, `translate` and `browserText` keys in renderer, feature React and package source are checked against the assembled catalogs in merge order. Includes catalog placeholder parity and statically visible call arguments. English copy keys are their own fallback, but semantic IDs need actual translations. |
| Hook injection | JSX/TSX components in the desktop renderer, its legacy feature renderer trees and feature/package React source. React imports and hook props are recognized, including destructuring and prop aliases. Wired hooks are permitted in the app's `App.tsx` and renderer composition directory. |
| Ownership and cycles | Maintained JS/TS and CSS under desktop source/scripts/Vite config, workspace packages, features, agent plugins and repo scripts/evals/journeys. Includes the plugin manifest entries and explicitly modeled computed bundled loaders. Uses original AST specifiers, per-owner TS resolution, source export conditions, CSS imports/assets and dependency-cruiser. Unresolved imports are distinct findings. Runtime and type-involving directed cycle edges are separate, including new edges within existing cycles. |
| Package conformance | Every actual `features/<f>` package is private `@difm/<f>` with kind feature and a workspace declaration. The root entry is required. The implemented layers use only the four additional approved entries. Each has live source, declarations and built JavaScript in condition order. No feature-to-feature/app/Electron dependencies, core-to-driver imports, React-to-adapters, production-to-testing or undeclared `@difm/*` dependencies. Adapter runtime dependencies remain at their owning layer. |
| Bind completeness | Each package gets one exported `bind<F>` in `composition/slices/<f>.ts`, referenced once in the exported `composition/manifest.ts` literal list/map. `composition/index.ts` must use the manifest. No second registration list. Legacy bind slots can be prepared before the vertical packages exist. |
| Rationale and freeze | Why-comment comparison is committed trusted base to committed HEAD. Normalized rationale can move within maintained source, but reports, baselines, generated files and sibling repos cannot satisfy it. A deliberate rewording can be recorded in the reviewed rewordings file. All 13 frozen sources stay visible to the other scanners and are checked against their adoption blobs. |

The file-size trend above 500 lines is **informational** and uses the fixed adoption sizes. Blanket `max-params`, dynamic translation keys and runtime interpolation checks are **deferred**. Static cycle and edge checks do not replace owner runtime verification. Evals, journeys, suites and browser checks are not part of these commands. The current scanner reads `pnpm-workspace.yaml` and still supports the legacy npm workspace declaration during adoption capture.

## Deliberate rationale rewordings

Edit the rationale in a maintained source file, then run `pnpm why:reword <file>` from the repository root. The command compares the working copy to the branch's merge base with `origin/main`. It records a single unambiguous replacement per invocation in `development/quality/why-rewordings.json`. If several comments were removed or added, pass the old and new text as quoted arguments after the file path. The command prints the normalized candidates for ambiguous changes.

Review and commit the JSON alongside the source change. Each entry records the repository-relative file and the normalized old and new comment text. A new entry must pair an old rationale removed from that file with a new rationale added in the same file. Each source and replacement can appear only once per file. Reviewers should verify that the replacement preserves the reason for the code.

The full guard reads both source and rewordings from the committed tree. The changed-file check reads the working copy. Previously reviewed entries remain valid while the replacement is present and the original is absent in the listed file. Remove an entry when its replacement goes away or moves. If you reword the replacement again, the command replaces the earlier entry. Removing the entry leaves the usual rationale-preservation check in force.

## Storage ratchet (R3a)

The storage check tracks each maintained source file with unledgered table DDL, and each file/table pair within that inventory. App Values is one store with two tables. Inline steps passed to the published Jini `migrate` are ledgered. The guard separately checks raw transaction-control SQL, including savepoints, outside the shared `@difm/storage/transaction` implementation. The exact working snapshot is `development/quality/storage-baseline.json`. It can only shrink or follow an exact rename. Before the integration base contains that snapshot, the guard derives the initial ceiling from the pre-R3a revision `d5c0ea32`. It also checks the most recent committed snapshot, when present, to prevent reintroducing a retired site.

## Renderer UI ratchet

The existing guard snapshot tracks exact UI findings, not just totals. On fix, remove those rows with the normal shrink-only preparation. Do not add allowances for new findings.

- Icon-only buttons need a translated tooltip or accessible name. An `aria-labelledby` ID may refer to an already translated label.
- A native or ARIA dialog needs a wired, visible X. Use `DialogX`, an icon close button, or a native dialog-submit X. When a header owns layout, pass the actual X as a `closeControl` slot so it can be checked at the dialog site.
- Render a friendly file-kind label instead of showing a raw MIME literal or field. Behavior-only values such as an input's `accept` are not visible copy.
- Use theme tokens for hex and literal RGB/HSL values, including CSS fallbacks. Quoted CSS text, asset URLs, and token-driven functional colors are not literal styling values.

These checks analyze static JSX and CSS. They do not prove runtime visibility, label translations through arbitrary helper calls, or arbitrary data flow.
