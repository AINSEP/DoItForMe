import assert from 'node:assert/strict';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createFixture } from './fixture.mjs';
import { waitForJson } from './artifacts.mjs';
import { visitRoute } from '../../evals/lib/route-url.mjs';

async function setup(t) {
  const f = await createFixture(undefined, 'interrupt', { withCompanion: false });
  t.after(() => f.close());
  const { page } = f;
  page.setDefaultTimeout(15000);
  await visitRoute({ page, route: '/chat' });
  const chat = page.locator('section.difm-chat[data-view=page]:visible').first();
  const send = async text => {
    const input = chat.locator('textarea.jini-composer-input');
    await input.fill(text);
    await input.press('Enter');
  };
  const stop = chat.locator('button.jini-composer-send--stop');
  const idle = () => stop.waitFor({ state: 'hidden' });
  return { f, page, chat, send, stop, idle };
}

function saved(f) {
  const db = new DatabaseSync(join(f.host.profile, 'chats.db'), { readOnly: true, timeout: 5000 });
  try { return db.prepare('SELECT role, content FROM ai_chat_messages ORDER BY position').all(); }
  finally { db.close(); }
}

test('a crashed engine releases the composer for the next turn', async t => {
  const { f, page, chat, send, stop, idle } = await setup(t);
  await send('tool-coverage crash now');
  await stop.waitFor();
  await idle();
  await chat.getByText('The assistant could not finish the reply. You can retry your message.').first().waitFor();
  await send('tool-coverage next question after a crash');
  await chat.getByText('Only the new question is answered.').waitFor();
  // The reply is on screen while it streams and is saved when the run ends, so wait for its row.
  const answered = () => saved(f).some(row => row.content.includes('Only the new question'));
  for (let i = 0; i < 100 && !answered(); i++) await page.waitForTimeout(100);
  assert.ok(answered());
});

test('a silent engine can be stopped after reloading the active chat', async t => {
  const { f, page, send, stop, idle } = await setup(t);
  await send('tool-coverage hang now');
  await waitForJson(join(f.root, 'hanging.json'));
  await page.reload();
  await stop.click();
  await idle();
  assert.ok(saved(f).some(row => row.content.includes('hang now')));
});

test('a restart during streaming leaves the question and permits a new turn', async t => {
  const { f, chat, send, idle } = await setup(t);
  await send('tool-coverage long answer for the studio');
  await chat.getByText('Long answer, part one', { exact: false }).waitFor();
  await f.restart();
  await chat.getByText('tool-coverage long answer for the studio', { exact: true }).first().waitFor();
  await idle();
  assert.ok(saved(f).some(row => row.content.includes('for the studio')));
  await send('tool-coverage next question on restart');
  await chat.getByText('Only the new question is answered.').waitFor();
});

for (const action of ['stop', 'restart']) {
  test(action + ' during a tool review closes the request without approval', async t => {
    const { f, chat, send, stop, idle } = await setup(t);
    await f.typedTurn(send, async ({ startCall }) => {
      // Stop or host shutdown can end the child before it can return a tool result.
      await startCall('execute_delegated_tool', review());
      const allow = chat.getByRole('button', { name: 'Approve selected' });
      await allow.waitFor();
      if (action === 'stop') await stop.click();
      else await f.restart();
      await allow.waitFor({ state: 'hidden' });
    });
    await idle();
    assert.ok(saved(f).some(row => row.content.includes('tool-coverage fixture')));
  });
}

function review() {
  return { toolId: 'chat.reviewActions', input: { actions: [{ tool: 'note.remove',
    target: { id: crypto.randomUUID(), revision: 1 }, recommended: false, reason: 'Review old copy' }] } };
}

test('another chat can decline and then approve the same request while a review stays open', async t => {
  const { f, chat, send, idle } = await setup(t);
  const db = new DatabaseSync(join(f.host.profile, 'app.db'), { readOnly: true, timeout: 5000 });
  t.after(() => db.close());
  await f.typedTurn(send, async ({ call }) => {
    const pending = call('execute_delegated_tool', review());
    const deny = chat.getByRole('button', { name: 'Deny all' });
    await deny.waitFor();
    await f.turn(async ({ call, callRaw, approve }) => {
      const title = 'Superseded packing list';
      const note = await call('execute_delegated_tool', { toolId: 'note.create', input: { title, body: 'Old sizes' } });
      const remove = () => callRaw('execute_delegated_tool', { toolId: 'note.remove', input: { id: note.id, revision: note.revision } });
      const removed = () => db.prepare('SELECT record_id FROM trash_items WHERE record_id=?').get(note.id);
      await Promise.all([remove(), approve([title], 'cancel')]);
      assert.equal(removed(), undefined);
      await Promise.all([remove(), approve([title], 'confirm')]);
      assert.equal(removed().record_id, note.id);
    });
    await deny.click();
    assert.deepEqual(await pending, { approved: [] });
  });
  await idle();
});
