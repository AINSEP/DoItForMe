// Question and review cards as a person meets them, against the built web host and the synthetic engine.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { captureFailure } from './artifacts.mjs';
import { createFixture } from './fixture.mjs';
import { visitRoute } from '../../evals/lib/route-url.mjs';

let fixture;
let directory;
before(async () => {
  directory = process.env.DIFM_COVERAGE_EVIDENCE ?? await mkdtemp(join(tmpdir(), 'difm-chat-evidence-'));
  fixture = await createFixture(directory, 'chat-card-replies', { withCompanion: false });
  await visitRoute({ page: fixture.page, route: '/chat' });
});
after(async () => {
  await fixture?.close();
  if (!process.env.DIFM_COVERAGE_EVIDENCE) await rm(directory, { recursive: true, force: true });
});

const chat = () => fixture.page.locator('section.difm-chat[data-view=page]:visible').first();
async function send(text) {
  const input = chat().locator('textarea.jini-composer-input');
  await input.fill(text);
  await input.press('Enter');
}
const idle = () => chat().locator('button.jini-composer-send--stop').waitFor({ state: 'hidden', timeout: 20_000 });

function browserTest(name, work) {
  test(name, async () => {
    try { await work(); }
    catch (error) {
      await captureFailure(fixture.page, directory, name.replace(/\W+/gu, '-').slice(0, 60));
      throw error;
    }
  });
}

browserTest('words typed while a question card waits answer it', async () => {
  // With no card waiting the words are not taken, so the pane can send them as a message.
  assert.deepEqual(await fixture.page.evaluate(() => window.difm.commands.invoke({
    id: 'chat.answerChoice', input: { conversationId: 'no-such-chat', answer: { __typedAnswer: 'Friday' } },
  })), { delivered: false });
  await fixture.typedTurn(send, async ({ call }) => {
    const pending = call('assistant_ask_choice', { question: 'Which day suits the delivery?',
      options: [{ value: 'mon', label: 'Monday' }, { value: 'tue', label: 'Tuesday' }] });
    await chat().locator('[data-choice-card=live]').waitFor({ timeout: 20_000 });
    await send('Neither, make it Friday');
    const result = await Promise.race([pending,
      fixture.page.waitForTimeout(8_000).then(() => assert.fail('The typed words did not reach the card.'))]);
    assert.equal(result.freeText, 'Neither, make it Friday');
  });
  await idle();
});

browserTest('a review card is framed, reads in words and keeps the exact call under View raw', async () => {
  await fixture.typedTurn(send, async ({ call }) => {
    const pending = call('execute_delegated_tool', { toolId: 'chat.reviewActions', input: { actions: [
      { tool: 'note.remove', target: { id: '00000000-0000-4000-8000-000000000009', revision: 1 }, recommended: false, reason: 'Still wanted.' },
    ] } });
    const card = chat().locator('[data-approval-inline]');
    await card.waitFor({ timeout: 20_000 });
    const frame = await card.evaluate((node) => {
      const { borderTopStyle, borderTopWidth, backgroundColor, paddingTop } = getComputedStyle(node);
      return { borderTopStyle, borderTopWidth, backgroundColor, padded: parseFloat(paddingTop) > 0 };
    });
    assert.deepEqual([frame.borderTopStyle, frame.borderTopWidth, frame.padded], ['solid', '1px', true]);
    assert.notEqual(frame.backgroundColor, 'rgba(0, 0, 0, 0)');
    const raw = card.locator('details');
    assert.equal(await raw.locator('summary').innerText(), 'View raw');
    assert.equal(await raw.getAttribute('open'), null);
    assert.match(await raw.locator('pre').textContent(), /"tool": "note\.remove"/u);
    // The raw call sits below both decisions.
    const bottoms = await Promise.all([card.getByRole('button', { name: 'Approve selected' }),
      card.getByRole('button', { name: 'Deny all' })].map(async (button) => (await button.boundingBox()).y));
    assert.ok((await raw.boundingBox()).y > Math.max(...bottoms));
    await card.getByRole('button', { name: 'Deny all' }).click();
    assert.deepEqual(await pending, { approved: [] });
  });
  await idle();
});

browserTest('the jump button leaves a queued message\'s buttons free', async () => {
  await fixture.page.setViewportSize({ width: 1100, height: 700 });
  await send('tool-coverage long answer about the tides');
  await chat().getByText('Long answer, part one of many.', { exact: false }).last().waitFor({ timeout: 20_000 });
  await send('A queued question about the harbour');
  const remove = chat().locator('.jini-message-user--queued').getByRole('button', { name: /remove/iu });
  await remove.waitFor({ timeout: 20_000 });
  const jump = chat().locator('.jini-message-list__jump-btn');
  await jump.waitFor({ timeout: 20_000 });
  // At each scroll position, the middle and every corner of each queued button must reach that button.
  const covered = await chat().locator('.jini-message-list').evaluate(async (list) => {
    const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const found = [];
    let checked = 0;
    for (let top = 0; top <= list.scrollHeight - list.clientHeight; top += 4) {
      list.scrollTop = top;
      await frame();
      if (!list.querySelector('.jini-message-list__jump-btn')) continue;
      for (const action of list.querySelectorAll('.jini-message-user--queued button')) {
        const { left, right, top: upper, bottom } = action.getBoundingClientRect();
        const points = [[(left + right) / 2, (upper + bottom) / 2], [left + 3, upper + 3], [right - 3, upper + 3],
          [left + 3, bottom - 3], [right - 3, bottom - 3]];
        for (const [x, y] of points) {
          const hit = document.elementFromPoint(x, y);
          if (!hit || !list.contains(hit)) continue;
          checked++;
          if (!action.contains(hit)) found.push({ top, action: action.getAttribute('aria-label') ?? action.textContent, by: hit.className });
        }
      }
    }
    return { checked, found: found.slice(0, 4) };
  });
  assert.ok(covered.checked > 0, 'No queued button was on screen with the jump button.');
  assert.deepEqual(covered.found, []);
  await remove.click();
  await chat().locator('button.jini-composer-send--stop').click();
  await idle();
});
