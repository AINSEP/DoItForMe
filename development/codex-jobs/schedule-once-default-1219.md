# New prompt schedules default to Once

Reproduced on `origin/main` at `8c075948`. The new editor inherited the weekday preset, and the create tool required a complete timing object before it could ask for the missing date and time. The defaults belong to DIFM's editor and create command.

The same five focused desktop tests went from 2 passed and 3 failed to 5 passed. Coverage includes the next local hour crossing midnight, recurring watches and retention, saving an existing weekly prompt, the one-time create default and missing-time question, and explicit daily recurrence.

The Playwright Chromium download returned HTTP 403 under the Cloud network policy. The editor tests ran through Scheduled Jobs in JSDOM. The AI cases exercised the registered tool with synthetic input.
