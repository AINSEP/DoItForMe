# Browser journeys 2026-12-04

Seeded profile, Playwright bundled Chromium, browser mode on localhost:5264. 2 passed, 3 failed.

| Section | Step | Result | Evidence |
| --- | --- | --- | --- |
| browser | Review and dismiss the browser runtime download | PASS |  |
| browser | Enable isolated browsing and install the runtime | FAIL | locator.check: Clicking the checkbox did not change its state Call log: - waiting for locator('main').getByRole('region', { name: 'Isolated browser', exact: true }).getByRole('switch', { name: 'Isolated browser' }) - locator resolved to <input role="switch" type="checkbox"/> - attempting click action - waiting for element to be visible, enabled and stable [Screenshot](2026-12-04-browser-evals-screenshots/browser-2.png) |
| browser | Allow a website and confirm the app can route to it | PASS |  |
| browser | Switch the preferred provider and keep it after reload | FAIL | locator.uncheck: Clicking the checkbox did not change its state Call log: - waiting for locator('main').getByRole('region', { name: 'Browser tab', exact: true }).getByRole('switch', { name: 'Browser tab' }) - locator resolved to <input checked role="switch" type="checkbox"/> - attempting click action - waiting for element to be visible, enabled and stable [Screenshot](2026-12-04-browser-evals-screenshots/browser-4.png) |
| browser | Revoke a site and remove the downloaded runtime | FAIL | locator.click: Timeout 6500ms exceeded. Call log: - waiting for locator('main').getByRole('region', { name: 'Isolated browser', exact: true }).getByRole('button', { name: 'Remove downloaded runtime', exact: true }) [Screenshot](2026-12-04-browser-evals-screenshots/browser-5.png) |
