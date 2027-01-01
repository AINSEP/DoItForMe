import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visitRoute } from '../../evals/lib/route-url.mjs';
import { createFixture } from './fixture.mjs';

const cases = [
  ['/office-docs', 'New document'],
  ['/office-sheets', 'New workbook'],
  ['/views?tab=new', 'Start a blank view'],
  ['/secrets', 'Add secret'],
  ['/secrets', 'API keys'],
  ['/schedules', 'From a recipe'],
  ['/settings?tab=workspace', 'Run setup wizard'],
];

test('Dismissing a workspace dialog returns to its keyboard launcher', async (t) => {
  const fixture = await createFixture(process.env.DIFM_COVERAGE_EVIDENCE ?? '.difm-integration/tool-coverage', 'dialog-keyboard');
  const { page } = fixture;
  try {
    for (const [route, name] of cases) {
      await t.test(name, async () => {
        await visitRoute({ page, route });
        const trigger = page.getByRole('button', { name, exact: true }).first();
        const dialog = page.getByRole('dialog');
        const opener = await trigger.elementHandle();
        await trigger.press('Enter');
        await dialog.first().waitFor();
        const disabled = await opener.evaluate((element) => element.disabled);
        await page.keyboard.press('Escape');
        await dialog.first().waitFor({ state: 'hidden' });
        await page.waitForFunction(() => document.activeElement !== document.body, undefined, { timeout: 2000 });
        if (name === 'Add secret' || name === 'Start a blank view') assert.equal(disabled, true);
        assert.ok(await trigger.evaluate((element) => document.activeElement === element));
      });
    }
  } finally {
    await fixture.close();
  }
});
