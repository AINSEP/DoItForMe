# PR 117 catalog loading

The failing desktop CI run reported 215 tests, with 214 passing, one failed file load, and zero skipped. The failure was in `chat-surfaces.test.ts` before it could register its tests.

The desktop Oxlint check passed for the changed catalog and generation scripts. The desktop tsrs check used `tsconfig.renderer.json` because the package has no `tsconfig.json`. It reported unresolved imports for unbuilt workspace dependencies and downstream type errors. CI runs the full checks with the workspace builds.

The generator writes the checked-in static catalog from the reviewed translation JSON files. Packet imports regenerate it automatically. The catalog guard reads the same runtime dictionaries and continues to check key coverage and placeholders. Partial locales use English for shared source messages while their translated entries take precedence.

## F117b boundary fixes

The translation scripts resolve the repository root from its `package.json` and get `localeCodes` from the public `@difm/contracts` entry. The translation CLI now uses the workspace build output, so run it from a checkout with built workspace dependencies.

The [pre-fix CI test job](https://github.com/AINSEP/DoItForMe/actions/runs/50488566057/job/155785961087) passed 299 tests with zero failures and zero skips. The [pre-fix gates job](https://github.com/AINSEP/DoItForMe/actions/runs/50488566057/job/155785961052) reported the two boundary findings in `paths.mjs`.

Cloud gates reached the error-copy ratchet after the two boundary findings cleared. The remaining finding came from an obsolete Spanish plugin entry with no matching source catalog key. Removing the entry and regenerating the catalog cleared the ratchet.

On the final patch, `pnpm run gates`, `pnpm run guards:fixtures`, and `pnpm run check:quick` passed. The generator changed only the obsolete entry in the checked-in catalog.
