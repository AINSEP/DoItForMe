# PR 117 catalog loading

The failing desktop CI run reported 215 tests, with 214 passing, one failed file load, and zero skipped. The failure was in `chat-surfaces.test.ts` before it could register its tests.

The desktop Oxlint check passed for the changed catalog and generation scripts. The desktop tsrs check used `tsconfig.renderer.json` because the package has no `tsconfig.json`. It reported unresolved imports for unbuilt workspace dependencies and downstream type errors. CI runs the full checks with the workspace builds.

The generator writes the checked-in static catalog from the reviewed translation JSON files. Packet imports regenerate it automatically. The catalog guard reads the same runtime dictionaries and continues to check key coverage and placeholders. Partial locales use English for shared source messages while their translated entries take precedence.
