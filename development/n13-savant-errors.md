# Savant error handling and shutdown review

The targeted Node tests ran with the workspace source condition and the desktop renderer loader where needed. The baseline passed 19 tests. Each of the eight additions failed on its original behavior. All 27 passed after the fixes.

| Finding | Regression observed before the fix | New tests |
| --- | --- | ---: |
| 1.1 | Dispatch treated a stale rotation as an incident and the dialog discarded recognized refusal copy. | 2 |
| 1.2 | The saved launch reason differed from the live event and an aborted start was saved as failed. | 2 |
| 1.3 | The feed command returned safe copy without reporting the source error. | 1 |
| 1.4 | Silent failures and failed credential directives lacked terminal metadata. | 2 |
| 2.2 | Shutdown reached both database closes without stopping goal expiry. | 1 |

Workspace compilation, a separate TypeScript check of the feature tests and `pnpm run check:quick` passed. Verification used local fixtures, including temporary vault storage. It did not include a full suite, live engines, network feeds, browser interaction or an Electron quit cycle.

Finding 2.1 remains open for the renderer hook branch. No approval or hook injection code changed. A saved status event and a live AG-UI event serve different consumers. The launch tests require one of each with a consistent reason. The silent failure fallback uses existing retry advice because projection has no incident ID.
