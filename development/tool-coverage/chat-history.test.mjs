import assert from 'node:assert/strict';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createFixture } from './fixture.mjs';
import { visitRoute } from '../../evals/lib/route-url.mjs';

async function send(panel, text) {
  const input = panel.locator('textarea.jini-composer-input');
  await input.fill(text);
  await input.press('Enter');
}

const main = page => page.locator('section.difm-chat[data-view=page]:visible').first();

test('an attachment stays with its renamed conversation when the picker reopens it', async t => {
  const f = await createFixture(undefined, 'attachment', { withCompanion: false });
  t.after(() => f.close());
  const { page } = f;
  page.setDefaultTimeout(15000);
  await visitRoute({ page, route: '/chat' });
  const panel = main(page);
  const name = 'packing-list.txt';
  await panel.locator('textarea.jini-composer-input').waitFor();
  await panel.locator('input[type=file]').first().setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from('Pack twelve lamps.') });
  await panel.getByText(name, { exact: false }).first().waitFor();
  await send(panel, 'tool-coverage next question about the attached packing list');
  await panel.getByText('Only the new question is answered.').waitFor();
  await panel.locator('button.jini-composer-send--stop').waitFor({ state: 'hidden' });
  const db = new DatabaseSync(join(f.host.profile, 'chats.db'), { readOnly: true, timeout: 5000 });
  t.after(() => db.close());
  const row = db.prepare("SELECT * FROM ai_chat_messages WHERE role = 'user'").get();
  assert.ok(JSON.stringify(row).includes(name));
  await page.evaluate(id => window.difm.chat.history.rename({ id, title: 'Lamp dispatch' }), row.conversation_id);
  await page.reload();
  await page.getByRole('button', { name: /^Lamp dispatch/u }).first().click();
  await panel.getByText(name, { exact: false }).first().waitFor();
  assert.equal(await panel.getByText('Only the new question is answered.').count(), 1);
});

test('a side conversation can finish while the main conversation is still streaming', async t => {
  const f = await createFixture(undefined, 'switch', { withCompanion: false });
  t.after(() => f.close());
  const { page } = f;
  page.setDefaultTimeout(15000);
  await visitRoute({ page, route: '/chat' });
  const panel = main(page);
  await send(panel, 'tool-coverage long answer about the harbour');
  await panel.getByText('Long answer, part one', { exact: false }).waitFor();
  const id = await page.evaluate(() => sessionStorage.getItem('difm-active-chat'));
  await visitRoute({ page, route: '/tasks' });
  await page.getByRole('button', { name: 'Open assistant', exact: true }).first().click();
  const dock = page.locator('section.difm-chat[data-view=dock]:visible').first();
  await dock.getByRole('button', { name: 'New chat', exact: true }).first().click();
  await send(dock, 'tool-coverage next question about the dock');
  await dock.getByText('Only the new question is answered.').waitFor();
  await visitRoute({ page, route: '/chat?conversation=' + id });
  await panel.locator('button.jini-composer-send--stop').click();
  await panel.locator('button.jini-composer-send--stop').waitFor({ state: 'hidden' });
  const db = new DatabaseSync(join(f.host.profile, 'chats.db'), { readOnly: true, timeout: 5000 });
  t.after(() => db.close());
  const read = () => db.prepare("SELECT conversation_id, content, run_status FROM ai_chat_messages WHERE role='assistant'").all();
  const mainReply = r => r.conversation_id === id && r.content.includes('harbour');
  const dockReply = r => r.conversation_id !== id && r.content.includes('Only the new question');
  // A reply is on screen before its row is written, so give both rows a bounded time to arrive.
  let replies = read();
  for (let i = 0; i < 100 && !(replies.some(mainReply) && replies.some(dockReply)); i++) {
    await page.waitForTimeout(100);
    replies = read();
  }
  assert.ok(replies.some(mainReply));
  assert.ok(replies.some(dockReply));
});
