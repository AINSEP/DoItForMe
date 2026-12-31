// The sidebar's floating drag label must be gone once a drag ends, however it ends.
// Not covered here: a release the page never receives, which @jini-ai/ui/sortable leaves stuck
// (development/sidebar-drag-report-2026-12-27.md).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createFixture } from './fixture.mjs';
import { visitRoute } from '../../evals/lib/route-url.mjs';

const viewport = { width: 1280, height: 800 };
const rowSelector = '.difm-sidebar-scroll [data-part="item"][data-handle]';
let fixture;
let page;

before(async () => {
  fixture = await createFixture(process.env.DIFM_COVERAGE_EVIDENCE ?? '.difm-integration/tool-coverage', 'sidebar-drag');
  page = fixture.page;
  await page.setViewportSize(viewport);
}, { timeout: 120_000 });
after(async () => { await fixture?.close(); });

const show = async (hash) => {
  await visitRoute({ page, route: hash });
  await page.waitForFunction((next) => location.pathname.startsWith(next), hash);
};

async function assertGone(when) {
  await page.locator('.jini-sortable-preview').waitFor({ state: 'detached', timeout: 5_000 })
    .catch(() => assert.fail('The floating drag label is still on screen ' + when));
  assert.equal(await page.locator('.difm-sidebar-scroll [data-dragging]').count(), 0, 'The sidebar still reports a drag ' + when);
}

/** Press a sidebar row and drag it two rows down, leaving the button held. */
async function startDrag() {
  await page.mouse.up();
  await page.setViewportSize(viewport);
  await show('/chat');
  // The address changes before the sidebar commits the route and reveals the active link.
  await page.locator('#difm-sidebar:not(.is-rail) a[href="/chat"][aria-current="page"]').waitFor();
  const source = page.locator(rowSelector).nth(2);
  const destination = page.locator(rowSelector).nth(4);
  await destination.waitFor();
  // Wait for the source to settle, then move to a point that actually hits the row.
  await source.locator('a').hover();
  const to = await destination.boundingBox();
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 3, to.y + to.height / 2, { steps: 8 });
  await page.locator('.jini-sortable-preview').waitFor();
}

const endings = [
  ['released over another row', () => page.mouse.up()],
  ['released outside the sidebar', async () => { await page.mouse.move(700, 400, { steps: 5 }); await page.mouse.up(); }],
  ['released outside the window', async () => { await page.mouse.move(-60, 300, { steps: 5 }); await page.mouse.up(); }],
  ['cancelled with Escape while held', () => page.keyboard.press('Escape')],
  ['collapsed by narrowing the window while held', async () => {
    await page.setViewportSize({ width: 560, height: viewport.height });
    await page.locator('.cms-nav.is-rail').waitFor();
  }],
  ['released after moving to another page', async () => { await show('/calendar'); await page.mouse.up(); }],
  ['released after moving to a file page, which collapses the sidebar', async () => {
    await show('/library');
    await page.locator('.cms-nav.is-rail').waitFor();
    await page.mouse.up();
  }],
];

for (const [name, end] of endings) {
  test('the drag label clears when the drag is ' + name, { timeout: 60_000 }, async () => {
    await startDrag();
    await end();
    await assertGone('after it was ' + name);
    await page.mouse.up();
    await show('/calendar');
    await assertGone('after a page change');
  });
}
