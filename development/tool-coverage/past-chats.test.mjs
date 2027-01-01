import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visitRoute } from '../../evals/lib/route-url.mjs';
import { createFixture } from './fixture.mjs';

test('Escape from chat search returns to Past chats without closing the assistant', async () => {
  const fixture = await createFixture(process.env.DIFM_COVERAGE_EVIDENCE ?? '.difm-integration/tool-coverage', 'past-chats');
  const { page } = fixture;
  const button = (name) => page.getByRole('button', { name, exact: true });
  try {
    await visitRoute({ page, route: '/dashboard' });
    await button('Open assistant').first().click();
    const trigger = button('Past chats');
    await trigger.click();
    const search = page.getByRole('searchbox', { name: 'Search chats' });
    await search.focus();
    await page.keyboard.press('Escape');
    await search.waitFor({ state: 'hidden' });
    assert.equal(await trigger.evaluate((element) => element === document.activeElement), true);
    await page.keyboard.press('Enter');
    await search.waitFor();
    await button('Hide conversations').click();
    assert.equal(await trigger.evaluate((element) => element === document.activeElement), true);
  } finally {
    await fixture.close();
  }
});

test('Keyboard rename returns to the same row on cancel and save', async () => {
  const fixture = await createFixture(process.env.DIFM_COVERAGE_EVIDENCE ?? '.difm-integration/tool-coverage', 'rename-chat');
  const { page } = fixture;
  try {
    await visitRoute({ page, route: '/chat' });
    const row = page.getByRole('list', { name: 'Chats' }).getByRole('listitem').first();
    await row.getByRole('button').first().focus();
    await page.keyboard.press('Tab');
    const rename = row.getByRole('button', { name: /^Rename /u });
    const editor = page.getByRole('textbox', { name: 'Chat name' });
    for (const key of ['Escape', 'Enter']) {
      assert.equal(await rename.evaluate((button) => button === document.activeElement), true);
      await page.keyboard.press('Enter');
      await editor.fill('Travel plans');
      await page.keyboard.press(key);
      await editor.waitFor({ state: 'hidden' });
      assert.equal(await rename.evaluate((button) => button === document.activeElement), true);
    }
    await row.getByText('Travel plans', { exact: true }).waitFor();
    await page.reload();
    await row.getByText('Travel plans', { exact: true }).waitFor();
  } finally {
    await fixture.close();
  }
});
