# Copyable cold-start timing test

Run it in cloud Playwright with an isolated home, app state and browser
profile. Start the real app with synthetic provider discovery. Do not launch
a real model or reuse an owner's sign-in, database or browser profile.

1. Copy OM's `development/e2e/startup-timing.mjs`. It uses Playwright request
   events and browser Paint Timing, with no app dependency.
2. Start the app and capture process start to server readiness. Attach
   `recordStartup` before navigation. Pass the app origin and a budget for
   each request. Exclude only documented long-lived channels such as SSE.
3. Call `firstPaint` after navigation. Measure chat from navigation until
   it can send a draft. Time settings, add-ons and model list from their
   respective UI actions until real controls or entries are ready.
4. Poll conditions with generous timeouts. Wait for measured requests to
   finish, write the report even on failure, and call `assertTimingBudget`.
   Do not assert individual pixel positions or sleep for the page to settle.

The report lists every measured request and milestone and prints the
slowest ten. Paths omit query strings and bodies. A late request, an
unfinished measured request, or a late/missing milestone fails the case.
OM starts with 30 s per request and UI milestone and 60 s for server ready.
Tighten an app's budgets from repeated healthy cloud observations.

OM wiring: `development/e2e/web.mjs`, `development/e2e/startup-witness.mjs`,
`development/e2e/scenarios/59-startup-timing.json` and `.github/workflows/e2e.yml`.
CI keeps `startup-timing.json` in scenario 59's web evidence directory.

Reference: [Playwright request events and timing](https://playwright.dev/docs/api/class-request).
