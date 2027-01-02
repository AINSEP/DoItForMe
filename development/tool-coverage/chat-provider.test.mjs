import assert from 'node:assert/strict';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { createFixture, runModel } from './fixture.mjs';
import { visitRoute } from '../../evals/lib/route-url.mjs';

const invoke = ({ call }, toolId, input = {}) => call('execute_delegated_tool', { toolId, input });

async function save(fixture, provider, value) {
  const panel = fixture.page.locator('section.difm-chat[data-view=page]:visible').first();
  const submit = async (text) => {
    const composer = panel.locator('textarea.jini-composer-input');
    await composer.fill(text);
    await composer.press('Enter');
  };
  await fixture.typedTurn(submit, async (turn) => {
    const pending = invoke(turn, 'secrets.requestCredential', { provider });
    const field = panel.locator('.difm-secret-form input[name=token]:visible');
    await Promise.all([pending, (async () => {
      await field.fill(value, { timeout: 12000 });
      await field.press('Enter');
      await field.waitFor({ state: 'hidden' });
    })()]);
  });
  await panel.locator('button.jini-composer-send--stop').waitFor({ state: 'hidden' });
  assert.ok(!(await panel.innerText()).includes(value));
}

async function refusal(t) {
  const seen = new Set();
  const server = createServer((request, response) => {
    const header = request.headers.authorization?.slice(7) ?? request.headers['x-api-key'] ?? request.headers['x-goog-api-key'];
    const key = header ?? new URL(request.url, 'http://127.0.0.1').searchParams.get('key');
    seen.add(key);
    response.writeHead(401, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: { message: 'Invalid API key ' + key } }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { seen, providerPort: server.address().port };
}

test('keys saved from chat cards survive reload and a host restart', async (t) => {
  const { seen, providerPort } = await refusal(t);
  const f = await createFixture(undefined, 'keys', { withCompanion: false, openCode: true, providerPort });
  t.after(() => f.close());
  const providers = ['openai', 'anthropic', 'google-gemini'];
  const check = () => f.turn(async (turn) => {
    const { keys } = await invoke(turn, 'keys.status');
    for (const provider of providers) assert.equal(keys.find(k => k.id === 'provider:' + provider)?.status, 'saved');
  });
  await visitRoute({ page: f.page, route: '/chat' });
  const values = providers.map(() => crypto.randomUUID());
  for (const [i, provider] of providers.entries()) await save(f, provider, values[i]);
  await f.page.reload();
  await check();
  await f.restart();
  await check();
  for (const [i, model] of ['openai/test', 'anthropic/test', 'gemini/test'].entries()) {
    await t.test(model, async () => {
      const stream = await runModel(f.page, 'fast-api', model);
      assert.ok(!stream.includes(values[i]));
      assert.ok(seen.has(values[i]), 'The saved value did not reach the loopback provider');
      assert.match(stream, /API keys/u);
    });
  }
});

test('the scripted CLI provider has a working key card', async (t) => {
  const { seen, providerPort } = await refusal(t);
  const f = await createFixture(undefined, 'cli', { withCompanion: false, openCode: true, providerPort });
  t.after(() => f.close());
  await visitRoute({ page: f.page, route: '/chat' });
  const value = crypto.randomUUID();
  await save(f, 'opencode', value);
  await f.page.reload();
  await f.restart();
  const agents = await f.turn(turn => invoke(turn, 'chat.rescanAgents'));
  assert.ok(agents.find(agent => agent.id === 'opencode').models.some(model => model.id === 'opencode/coverage-paid'));
  const free = await runModel(f.page, 'opencode', 'opencode/coverage-free');
  assert.ok(!free.includes(value));
  assert.ok(!seen.has(value), 'An isolated free session must keep its private configuration');
  seen.clear();
  const stream = await runModel(f.page, 'opencode', 'opencode/coverage-paid');
  assert.ok(!stream.includes(value));
  assert.ok(seen.has(value), 'The key did not reach the scripted CLI provider');
  assert.match(stream, /API keys/u);
});

const delivery = [
  ['task.create', { title: 'Collect display stands' }],
  ['task.create', { title: 'Book courier' }],
  ['note.create', { title: 'Loading bay', body: 'Use the ramp.' }],
  ['files.folder.create', { name: 'Gallery dispatch' }],
  ['doc.create', { title: 'Packing memo', markdown: 'Lift with two people.' }],
  ['sheet.create', { title: 'Courier quotes' }],
  ['deck.create', { title: 'Gallery briefing', slides: [{ layout: 'title', title: 'Transport', subtitle: 'Monday', notes: '' }] }],
  ['memory.propose', { text: 'Gallery deliveries use the ramp.', kind: 'fact' }],
  ['calendar.create', { title: 'Gallery setup', start: '2033-05-02T09:00:00Z', end: '2033-05-02T10:00:00Z', timeZone: 'UTC' }],
  ['task.list', { query: 'courier' }],
  ['memory.search', { query: 'Gallery deliveries' }],
  ['schedule.list', {}],
  ['files.list', {}],
  ['doc.list', { query: 'Packing memo' }],
  ['sheet.list', { query: 'Courier quotes' }],
  ['deck.list', { query: 'Gallery briefing' }],
];

function scriptedProvider() {
  const results = [];
  let limited = false;
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const { messages } = JSON.parse(Buffer.concat(chunks).toString());
    const last = messages.at(-1);
    if (last.role === 'tool') {
      results.push(last.content);
      return answer(response, { content: 'Checked.' }, 'stop');
    }
    if (results.length === 5 && !limited) {
      limited = true;
      response.writeHead(429, { 'Content-Type': 'application/json' });
      return response.end(JSON.stringify({ error: { message: 'Rate limit reached' } }));
    }
    const [toolId, input] = delivery[results.length];
    return answer(response, { tool_calls: [{ index: 0, id: 'job-' + results.length, type: 'function',
      function: { name: 'execute_delegated_tool', arguments: JSON.stringify({ toolId, input }) } }] }, 'tool_calls');
  });
  return { server, results };
}

function answer(response, delta, finish) {
  response.writeHead(200, { 'Content-Type': 'text/event-stream' });
  for (const [part, reason] of [[delta, null], [{}, finish]]) {
    response.write('data: ' + JSON.stringify({ choices: [{ index: 0, delta: part, finish_reason: reason }] }) + '\n\n');
  }
  response.end('data: [DONE]\n\n');
}

test('a gallery delivery survives a mid-chat rate limit with each requested record saved once', async t => {
  const { server, results } = scriptedProvider();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const f = await createFixture(undefined, 'gallery', { withCompanion: false, providerPort: server.address().port });
  t.after(() => f.close());
  await visitRoute({ page: f.page, route: '/chat' });
  await save(f, 'openai', crypto.randomUUID());
  const thread = await f.page.evaluate(() => window.difm.chat.history.create());
  const run = prompt => runModel(f.page, 'fast-api', 'openai/test', thread.id, prompt);
  for (const [i, [toolId, input]] of delivery.entries()) {
    const prompt = 'Gallery move, step ' + (i + 1) + ': ' + toolId + ' ' + JSON.stringify(input);
    if (i === 5) assert.match(await run(prompt), /usage limit/u);
    assert.match(await run(prompt), /RUN_FINISHED/u);
    assert.equal(results.length, i + 1);
  }
  const records = results.map(text => JSON.parse(text));
  assert.equal(records[9].rows[0].id, records[1].id);
  assert.equal(records[10].entries[0].id, records[7].id);
  assert.equal(records[12].folders[0].id, records[3].id);
  assert.equal(records[13][0].id, records[4].id);
  assert.equal(records[14][0].id, records[5].id);
  assert.equal(records[15].decks[0].id, records[6].id);
  const db = new DatabaseSync(join(f.host.profile, 'app.db'), { readOnly: true, timeout: 5000 });
  t.after(() => db.close());
  assert.equal(db.prepare("SELECT count(*) n FROM tasks WHERE title IN ('Collect display stands', 'Book courier')").get().n, 2);
  assert.equal(db.prepare("SELECT body FROM notes WHERE title='Loading bay'").get().body, 'Use the ramp.');
  assert.ok(db.prepare('SELECT id FROM memory_entries WHERE text=?').get(delivery[7][1].text));
  for (const title of ['Packing memo', 'Courier quotes']) {
    assert.equal(db.prepare('SELECT count(*) n FROM office_items WHERE title=?').get(title).n, 1);
  }
  const chats = new DatabaseSync(join(f.host.profile, 'chats.db'), { readOnly: true, timeout: 5000 });
  t.after(() => chats.close());
  const replies = chats.prepare("SELECT events_json FROM ai_chat_messages WHERE conversation_id=? AND role='assistant' AND run_status='succeeded' ORDER BY position").all(thread.id);
  assert.equal(replies.length, delivery.length);
  for (const row of replies) {
    const events = JSON.parse(row.events_json ?? '[]');
    assert.equal(events.filter(e => e.kind === 'tool_use').length, 1);
    assert.equal(events.filter(e => e.kind === 'tool_result').length, 1);
  }
  await visitRoute({ page: f.page, route: '/chat?conversation=' + thread.id });
  await f.page.reload();
  await f.page.locator('[data-message-id]').filter({ hasText: 'Checked.' }).first().waitFor();
  const reply = f.page.locator('section.difm-chat[data-view=page] [data-message-id]').filter({ hasText: 'Checked.' }).last();
  await reply.locator('.jini-tool-group__toggle').first().click();
  await reply.locator('.op-card-head').first().click();
  assert.match(await reply.innerText(), /Gallery briefing/u);
  assert.equal(await reply.locator('.op-output').innerText(), 'Returned decks, nextOffset.');
});

test('selecting a paid CLI model before saving a key points to the existing API keys dialog', async t => {
  const { seen, providerPort } = await refusal(t);
  const f = await createFixture(undefined, 'unconfigured', { withCompanion: false, openCode: true, providerPort });
  t.after(() => f.close());
  await visitRoute({ page: f.page, route: '/chat' });
  const selection = await f.turn(async turn => {
    const agents = await invoke(turn, 'chat.rescanAgents');
    const engine = agents.find(agent => agent.id === 'opencode');
    assert.ok(engine.models.some(m => m.id === 'opencode/coverage-free'));
    const selection = { agentId: 'opencode', model: 'opencode/coverage-paid' };
    const selected = await invoke(turn, 'chat.setSelection', selection);
    assert.equal(selected.model, selection.model);
    return selected;
  });
  const run = () => runModel(f.page, selection.agentId, selection.model);
  assert.match(await run(), /API keys/u);
  assert.ok(seen.has('undefined'));
  const value = crypto.randomUUID();
  // Paid runs can use their own login and do not have app tools to request a card.
  await f.page.getByRole('button', { name: 'Add your API keys' }).first().click();
  const row = f.page.locator('.difm-key-row').filter({ hasText: /opencode/iu });
  await row.getByRole('button', { name: 'Add key' }).click();
  await row.locator('input[name=value]').fill(value);
  await row.locator('button[type=submit]').click();
  await row.locator('[data-status=saved]').waitFor();
  await f.page.keyboard.press('Escape');
  const saved = await f.turn(turn => invoke(turn, 'chat.getSelection'));
  assert.equal(saved.model, selection.model);
  assert.equal(saved.agentId, selection.agentId);
  assert.match(await run(), /API keys/u);
  assert.ok(seen.has(value));
});
