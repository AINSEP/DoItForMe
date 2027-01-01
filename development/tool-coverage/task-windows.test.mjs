import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFixture, waitForRecordHref } from './fixture.mjs';

test('saving a title from another window preserves a concurrent change to the notes', async (t) => {
  const fixture = await createFixture();
  t.after(() => fixture.close());
  const { page } = fixture;
  const { id } = await page.evaluate(() => window.difm.tasks.create({
    title: 'Plan delivery', fields: { notes: 'Original pickup' },
  }));
  await fixture.turn(async ({ call }) => {
    await call('execute_delegated_tool', { toolId: 'task.open', input: { id } });
  });
  await waitForRecordHref(fixture, '/tasks?task=' + id);
  const second = await page.context().browser().newPage({ storageState: await page.context().storageState() });
  await second.route('**/*', (route) => new URL(route.request().url()).origin === fixture.host.url ? route.continue() : route.abort());
  await second.goto(page.url());
  await second.getByRole('button', { name: 'Edit task', exact: true }).click();
  const title = second.locator('input[name="title"]');
  await title.fill('Plan delivery 📦');
  const notes = 'Collect at 北門, “side door”';
  await page.evaluate(({ id, notes }) => window.difm.tasks.update({ id, fields: { notes } }), { id, notes });
  await second.getByRole('button', { name: 'Save changes', exact: true }).click();
  await title.waitFor({ state: 'hidden' });
  await page.reload();
  const { task } = await page.evaluate((id) => window.difm.tasks.detail({ id }), id);
  assert.equal(task.title, 'Plan delivery 📦');
  assert.equal(task.fields.notes, notes);
});
