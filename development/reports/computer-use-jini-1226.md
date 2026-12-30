# Computer use on Jini, 12-26

Switched to `@jini-ai/computer-use` 0.7.57: grant, hand-over and element rules (with the app's own restricted-app list),
tool inputs, audit and settings storage (`/sqlite`), the Cua driver, installer and website sign-in (`/cua`).

Kept in the app: the control session and host, the local MCP bridge and the bundled plugin, the Stop banner, hotkey,
clipboard prompt and one-run lock.

## Needs Jini

1. A `wait_for` that checks only the screen it returns. Jini 0.7.57 ends control when any poll sees a protected screen,
   which is stricter than the app. Its service builds its own session, so the app's session and host stay until then.
2. `@jini-ai/agent-plugins/computer-use` asks approval for each input and has no app grants, restricted apps, hand-over
   rules or audit, and no local MCP connection for external clients.
3. A lock that keeps one chat run in control of the computer until it ends.

## Run (Linux cloud container, Node 24)

Passed: workflow check, React hook findings, `gates`, `guards:fixtures`, `tool-coverage`, `test`, Linux unpacked
package, asar dependency check, packaged boot, `coverage`.

- Playwright's pinned Chromium (1255) was not installed; the container's build 1243 stood in for it.
- The old and new Cua drivers gave identical results against one fake driver process, as macOS, Windows and Linux.
- Two wiring tests were added after that run and passed on their own, on the old code and the new.
- Not run: `savant-task.yml` (a paid agent dispatch, not a check), artifact uploads, and a manual UI pass (no renderer
  file changed).

## Only checkable on a real Mac or Windows PC

Real Cua Driver and OS permissions, the Stop banner and global shortcut, the clipboard dialog, the driver download,
website sign-in in a real browser, and the signed packaged app.
