// Run against a browser-mode dev server with a throwaway DIFM_USER_DATA_DIR:
// node apps/desktop/src/renderer/nav/sidebar-drop.browser.mjs http://localhost:<port>
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

import { visitRoute } from '../../../../../evals/lib/route-url.mjs';

const url = process.argv[2];
assert.ok(url, 'Pass the browser-mode URL for a throwaway DIFM profile.');
const browser = await chromium.launch({ executablePath: process.env['CHROMIUM_PATH'] });
let passed = 0;
const failures = [];

async function check(name, run) {
  try {
    await run();
    passed++;
    console.log('PASS', name);
  } catch (error) {
    failures.push({ name, error });
  }
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'en-US' });
  page.setDefaultTimeout(8000);
  page.setDefaultNavigationTimeout(60_000);
  const writes = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith('/difm:app:change-sidebar')) writes.push(request);
  });
  const sidebar = page.locator('#difm-sidebar');
  const groups = sidebar.locator('[data-part="group"]');
  const header = (id) => sidebar.locator(`[data-handle="group:${id}"] > [data-part="header"]`);
  const order = () => groups.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-handle')));
  const reload = async () => {
    await page.reload();
    await header('work').waitFor();
  };
  const point = async (id) => {
    const box = await header(id).boundingBox();
    assert.ok(box, 'The section header is visible');
    return { x: box.x + 24, y: box.y + box.height / 2 };
  };
  const move = ({ x, y }) => page.mouse.move(x, y, { steps: 12 });
  const start = async () => {
    const origin = await point('work');
    const destination = await point('office');
    await move(origin);
    await page.mouse.down();
    await move(destination);
    await sidebar.locator('[data-part="root"][data-dragging="group"]').waitFor();
    return { origin, destination };
  };
  const finish = async () => {
    await page.mouse.up();
    await sidebar.locator('[data-part="root"][data-dragging]').waitFor({ state: 'detached' });
  };
  const settle = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const observeSave = () => page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/difm:app:change-sidebar'));

  await page.goto(url);
  await page.getByRole('dialog', { name: 'Set up your workspace' }).getByRole('button', { name: 'Close', exact: true }).click();
  await header('work').waitFor();
  const initial = await order();
  const swapped = initial.slice();
  const work = initial.indexOf('group:work');
  const office = initial.indexOf('group:office');
  assert.equal(office, work + 1, 'Use a throwaway profile with the default sidebar order');
  [swapped[work], swapped[office]] = [swapped[office], swapped[work]];
  const expectUnchanged = async () => {
    await settle();
    assert.equal(writes.length, 0);
    assert.deepEqual(await order(), initial);
  };

  await check('click a section chevron without reordering', async () => {
    const button = header('work').getByRole('button', { name: /the Work section/i });
    await button.click();
    assert.equal(await button.getAttribute('aria-expanded'), 'false');
    await button.click();
    assert.equal(await button.getAttribute('aria-expanded'), 'true');
    await expectUnchanged();
  });
  await check('Escape cancels a section drag', async () => {
    await start();
    await page.keyboard.press('Escape');
    await finish();
    await expectUnchanged();
  });
  await check('drag back to the starting section', async () => {
    const { origin } = await start();
    await move(origin);
    await finish();
    await expectUnchanged();
  });
  await check('drop on Office writes once and persists across reload', async () => {
    await start();
    const saved = observeSave();
    await finish();
    assert.ok((await saved).ok());
    assert.equal(writes.length, 1);
    assert.deepEqual(await order(), swapped);
    await reload();
    assert.deepEqual(await order(), swapped);
    writes.length = 0;
  });
  await check('keyboard reorder writes once and restores the original order', async () => {
    const saved = observeSave();
    await header('office').getByRole('button', { name: /the Office section/i }).press('Alt+ArrowDown');
    assert.ok((await saved).ok());
    assert.equal(writes.length, 1);
    assert.deepEqual(await order(), initial);
    await reload();
    assert.deepEqual(await order(), initial);
    writes.length = 0;
  });
  await check('deliberate drop over the main pane cancels with zero writes', async () => {
    const { destination } = await start();
    const box = await sidebar.boundingBox();
    assert.ok(box);
    await move({ x: box.x + box.width + 220, y: destination.y });
    await finish();
    await settle();
    const requested = writes.length;
    const immediate = await order();
    if (requested) await writes.at(-1).response();
    await reload();
    assert.deepEqual({ requested, immediate, reloaded: await order() },
      { requested: 0, immediate: initial, reloaded: initial });
  });

  // A short window: the menu is taller than its box, so the current page's entry can be out of sight.
  await page.setViewportSize({ width: 1440, height: 420 });
  const box = sidebar.locator('.difm-sidebar-scroll');
  const current = box.locator('a[aria-current="page"]');
  const state = () => box.evaluate((node) => {
    const link = node.querySelector('a[aria-current="page"]');
    const outer = node.getBoundingClientRect();
    const inner = link.getBoundingClientRect();
    return { top: node.scrollTop, page: document.scrollingElement.scrollTop, focused: document.activeElement?.tagName,
      shown: link.getClientRects().length > 0 && inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1 };
  });
  const open = async (href) => {
    await visitRoute({ page, route: href });
    await box.locator(`a[href="${href}"][aria-current="page"]`).waitFor({ state: 'attached' });
    await settle();
    await settle();
  };
  const scrollTo = async (top) => {
    await box.evaluate((node, value) => { node.scrollTop = value; }, top);
    await settle();
  };
  const links = () => box.locator('a.cms-item[href]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')));
  const followsThePage = async () => {
    const all = await links();
    const [first, last] = [all[0], all.at(-1)];
    await open(first);
    await scrollTo(0);
    await page.evaluate(() => document.activeElement?.blur());
    await open(last);
    const after = await state();
    assert.deepEqual({ shown: after.shown, page: after.page, focused: after.focused }, { shown: true, page: 0, focused: 'BODY' });
    assert.ok(after.top > 0, 'The list moved');
    await open(first);
    assert.equal((await state()).shown, true);
    // An entry already in view leaves the list where it is.
    await scrollTo(0);
    await open(all[1]);
    assert.equal((await state()).top, 0);
  };
  await check('the wide sidebar brings the current page into view', followsThePage);
  await check('the collapsed sidebar brings the current page into view', async () => {
    await sidebar.getByRole('button', { name: 'Collapse sidebar' }).click();
    try { await followsThePage(); }
    finally { await sidebar.getByRole('button', { name: 'Expand sidebar' }).click(); }
  });
  await check('a page inside a closed section neither opens it nor moves the list', async () => {
    const all = await links();
    const last = all.at(-1);
    const section = await box.locator(`a[href="${last}"]`).evaluate((node) => node.closest('[data-handle^="group:"]').getAttribute('data-handle'));
    const toggle = sidebar.locator(`[data-handle="${section}"] > [data-part="header"] button[aria-expanded]`);
    await open(all[0]);
    await toggle.click();
    await scrollTo(0);
    // A closed section has no current row to wait for, so wait for the page itself.
    await visitRoute({ page, route: last });
    await page.locator(`.difm-page-content[data-agent-page="${last.slice(1)}"]`).waitFor({ state: 'attached' });
    await settle();
    await settle();
    assert.deepEqual({ top: await box.evaluate((node) => node.scrollTop), expanded: await toggle.getAttribute('aria-expanded'),
      hidden: await current.isHidden() }, { top: 0, expanded: 'false', hidden: true });
    await toggle.click();
  });
  await check('a page change during a section drag leaves the list alone', async () => {
    const all = await links();
    await open(all[0]);
    await scrollTo(0);
    const origin = await point('work');
    await move(origin);
    await page.mouse.down();
    await page.mouse.move(origin.x, origin.y + 12, { steps: 6 });
    await sidebar.locator('[data-part="root"][data-dragging="group"]').waitFor();
    const before = (await state()).top;
    await open(all.at(-1));
    const during = (await state()).top;
    await page.keyboard.press('Escape');
    await finish();
    assert.equal(during, before);
  });
} finally {
  await browser.close();
}
for (const { name, error } of failures) console.error('FAIL', name, error);
console.log(`${passed} passed, ${failures.length} failed`);
process.exitCode = failures.length ? 1 : 0;
