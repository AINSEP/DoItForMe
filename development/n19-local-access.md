# Local access verification

The branch was rebased onto `e0150eb9` on origin/main. The December 11 decision makes every local program a trusted API caller by default. Both modes check the request’s loopback addresses, exact Host, Origin and Fetch Metadata. The existing isolated MCP iframe serves only its static sandbox document on the separate IP origin.

The settings store keeps one mode and a confirmation marker in one transaction. The marker protects against changing or deleting the mode alone. Anyone able to rewrite the entire database or replace the application is outside that guarantee.

The browser receives an HttpOnly, SameSite=Strict cookie during shell navigation so that a lock from an active agent stream can take effect immediately. Open mode accepts requests with no cookie. The Settings lock response sets it again, including after a cookie clear. On a locked restart the automatically opened window redeems a single-use launch link. Only browser Settings shows the current MCP bearer token. The Electron shell has no HTTP listener.

## Verification in Cloud

- Built the web host and ran route parity with zero classification errors across 723 routes and IPC actions. The playbook fixture check passed.
- Ran the desktop tsx test runner on both local-access tests, app-data-ipc and agent-approval. All nine tests passed, including real HTTP requests and WebSocket upgrade refusals.
- Ran the targeted “Lock local access from chat” behavior test with the synthetic engine and an isolated profile. Playwright used the fixture’s system Chromium fallback after its download endpoint returned 403. Verified agent lock, anonymous socket termination, user unlock, locking after clearing cookies, reloading and agent unlock through the approval card.
- `DIFM_GUARD_BASE=origin/main pnpm run guards` and `DIFM_GUARD_BASE=origin/main pnpm run check:quick` passed.

## Picker regression after the rebase

The assertion at `development/tool-coverage/behavior-e.test.mjs:219` compares the original preference with the intended choice **before** the test saves it. The unchanged test can see a different value depending on which renderer write reaches the store first.

I compared fresh synthetic profiles on the original PR and an independent build of `origin/main` at `a3ed71cd`. Both already had the fixture model selected before an explicit choice. Opening the assistant and rescanning produced two renderer requests to `difm:chat:save-selection` and a read of the temporary fallback model. Main can pass the assertion while this happens. The comparison did not implicate the local-access settings write.

DIFM now uses the public chat pane resolver to calculate the display selection for each inventory snapshot. It still sends explicit changes through the picker save handler. On the fixed branch the same check recorded zero automatic saves. The fresh store remained empty until an explicit command selected the model, which survived another rescan and a page reload. All 21 targeted chat IPC, picker persistence, local-access, settings and approval tests passed.

The full tool-coverage run passed 123 tests with no skips and covered all 453 executable tools. The separate demo capability report flagged the shared Chrome tab inspection gap. The repository guards and check:quick passed with DIFM_GUARD_BASE=origin/main.
