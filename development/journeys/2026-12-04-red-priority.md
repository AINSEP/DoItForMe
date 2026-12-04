# Browser journeys 2026-12-04

Seeded profile, Playwright bundled Chromium, browser mode on localhost:5265. 1 passed, 1 failed.

| Section | Step | Result | Evidence |
| --- | --- | --- | --- |
| tasks-to-do | Close the task dialog by X and Escape | PASS |  |
| tasks-to-do | Create a fully specified To-do and verify its fields | FAIL | Expected values to be strictly equal: 'normal' !== 'high' [Screenshot](2026-12-04-red-priority-screenshots/tasks-to-do-2.png) |
