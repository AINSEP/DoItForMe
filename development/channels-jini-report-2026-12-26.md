# Discord, WhatsApp, Slack and Signal on Jini's channel servers (2026-12-26)

The four app plugins now run the servers published in `@jini-ai/agent-plugins` 0.7.57, the way Telegram already does.
Each app folder keeps the manifest and the setup skill. Email and Gmail are unchanged.

## Run in a Linux cloud container (Node 24)

- `jini-host-checks ci-workflow`, `check-react-hooks.mjs`: passed.
- `pnpm run gates`, `pnpm run guards:fixtures`: passed.
- `xvfb-run -a pnpm run tool-coverage` (562 of 562 executable tools covered, 0 failures), `pnpm test`: passed.
- The container's clone was shallow at first, so the history guards needed a full fetch. The pinned Chromium build was
  not installed; the runs used the preinstalled one.
- Package smoke (unpacked Linux build, asar dependency check, packaged boot): passed.
- `channel-*.test.ts`: the real messaging service, vault and bridge over each Jini server, with stand-in networks and
  state seeded as the app stored it before. No channel connects again.

## Not run

- Real Discord, WhatsApp, Slack or Signal accounts.
- The Coverage workflow (manual measurement) and `savant-task` (a paid job runner, not a check).
- Browser-mode hand-check: no screen or control changed.
