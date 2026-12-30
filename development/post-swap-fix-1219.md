# December 19 post-swap verification

The initial baseline was `7fb63d7c4d2fcb0ab0b885b5ed8ce2bba0d832e1`. The frozen
install and gates passed. The built desktop suite passed 311 tests. The recursive
run passed 138 PDF tests and 310 desktop tests and reproduced one legacy
trace-store failure. The reader received SQLite error 14 after a flush promise
resolved before the worker had created its database. PR #143 subsequently retired
that unused writer and added coverage around the published SQLite provider.

Main then advanced to `8dca530a0446c8d862d5ea0d174f47f74707d6ae`. The frozen install
failed with `ERR_PNPM_LOCKFILE_MISSING_DEPENDENCY` for `@jini-ai/core@0.7.28`.
The commands and editor merges added pins for that version after the shared
workspace release had moved to 0.7.32. Their lockfile importers named 0.7.28, and
the resolved core package and snapshot in the lockfile were both 0.7.32.

Both manifests and their importers now use 0.7.32. The frozen install passes
with pnpm 10.33.2. The new package pin checks failed twice against the original
manifest versions and passed twice with the aligned pins, with no skips.

Jini check: `@jini-ai/core` for command input errors and `@jini-ai/core/text` for
editor labels.

After installing dependencies, the desktop baseline caught another app issue.
Renderer translations, native dialogs, chat fallback messages, and editor
fallback labels passed empty proxies to `@jini-ai/core/text`. Its published
interpolator uses own properties, so none of the supplied values were visible.
The four callers now pass their actual value maps.

JINI BUG: @jini-ai/provider-plugins@0.7.31: migrated trace assertions receive a
generic batch-drop message and an additional SQLite error-code span attribute.
Specify the structured SQLite failure kinds and stored span fields while keeping
raw driver messages out of general diagnostics.
