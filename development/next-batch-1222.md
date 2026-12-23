# Desktop finishing work

The feature branch was created from `origin/batch/codex-1222h` at `079b19fee3ce84926864620cb6aba7076048e1ea`. The draft pull request targets `main`.

## Part 1 · Check for updates

`git grep` found no `app.checkUpdates`, `checkForUpdates` or `app-update-check` in the app and feature sources on the requested base. `git show` on `origin/codex/settings-update-check` recovered the old command and quick settings row. That implementation makes requests to the GitHub API directly. The old branch was read without merging it.

The installed `@jini-ai/desktop-host` 0.7.47 README and declarations expose two update entry points. `./electron/updates` wraps a native updater and its dialogs. `./app-version` exposes a renderer controller whose bridge returns `Promise<void>`. The installed `@jini-ai/platform/http/guarded` supplies guarded HTTP transport. The installed capabilities lack a GitHub release reader that returns data to both the menu and command. The vendor API rule in `development/jini-queued.json` applies to this integration, so the app implementation is deferred.

JINI GAP: Expose an on-demand GitHub stable release lookup that accepts guarded fetch and clock ports, distinguishes unpublished releases from request failures, and returns the version and release URL as data.
