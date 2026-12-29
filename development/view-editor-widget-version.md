# View Editor widget version validation

The server looks up a saved widget by qualified ID and version. The editor used only the ID, so a newer widget could impose a required field on an older page during a parameter-only save. The editor now supplies the existing Jini canvas form validator with the schema for the saved version. If that version is missing, the editor follows the server's existing repair behavior.

PR #370 merged during verification. The original branch tip and the resulting main tip had identical trees.

- The page-settings regression failed on the original lookup because Save was blocked. All 12 View Editor tests passed with the fix.
- Gates and guard fixtures passed.
- Tool coverage passed with 562 executable tools covered and zero failures. Diagnostic files were generated locally. GitHub artifact upload requires a workflow run.
- Frozen dependency installation passed with the pinned pnpm 10.33.2. The workspace supplied Node 24.
- The privileged headless dependency and FFmpeg install commands failed in the local environment. Tool coverage used a workspace copy of Xvfb, and testing used the preinstalled FFmpeg.
- Both pinned Playwright Chromium installs returned HTTP 403. The full test command passed 1,986 tests and failed five at browser launch. Those five passed on retry with system Chromium.
