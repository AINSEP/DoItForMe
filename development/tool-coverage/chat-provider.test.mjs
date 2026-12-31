import assert from 'node:assert/strict';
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
