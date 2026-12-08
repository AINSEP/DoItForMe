# Running the Open Marketing regression checks

Run only in the Codex Cloud sandbox for this job. Build the loopback web host, then use the Node runner with headless Chromium. It uses newly allocated temporary directories and a loopback port, synthetic CLI executables, and a metadata-only MCP companion. No production accounts, service delivery, demo-script cases, journeys or headed runs.

```sh
pnpm --filter difm-desktop run build:web
node --disable-warning=ExperimentalWarning development/om-lessons/timing.mjs
node --conditions=@difm/source --import tsx --test development/om-lessons/regressions.test.mts
node --disable-warning=ExperimentalWarning --test development/om-lessons/state-checks.test.mjs
```

The Playwright-bundled browser is the default. If its distribution is unavailable in the cloud network, use `OM_CHROMIUM_EXECUTABLE=/usr/bin/chromium` with the cloud's installed Chromium. The suite always sets `headless: true`. It prints measured phases and failures as JSON and exits nonzero for an unmet invariant or budget. The idle proof intentionally waits about 30 seconds on a genuine idle fake stream.

OM28 and OM29 assert behavior missing from the pinned Jini release and are counted as upstream TODOs. An optional `ids` array on an eval `capture` check scopes the later same-name `unchanged` comparison to those exact existing records. Omitting it retains the strict full-kind comparison. Egress and other no-write checks are independent.
