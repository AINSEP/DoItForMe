import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { after, before } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createFixture } from './fixture.mjs';
import { credential, telegramFixture } from './fixture-telegram.mjs';
import { coverageTests } from './record.mjs';

// One command or more per tool group a normal chat has. A group that drops out of a run type fails here.
const groups = {
  calendar: ['calendar.read', 'calendar.create', 'calendar.update'],
  mail: ['messaging.connections', 'messaging.send'],
  'web search and reading': ['web.fetch', 'integration.listTools', 'integration.call'],
  'weather and home control': ['plugin.load', 'plugin.callRead', 'plugin.control'],
  schedules: ['schedule.overview', 'schedule.create', 'schedule.update', 'schedule.setPaused', 'schedule.delete'],
};

const directory = process.env.DIFM_COVERAGE_EVIDENCE;
const telegram = telegramFixture();
let server;
let fixture;
const test = coverageTests(directory, () => fixture?.page);

before(async () => {
  server = createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json');
    try { response.end(await telegram.respond(request)); }
    catch (error) { response.writeHead(400).end(JSON.stringify({ ok: false, error: error.message })); }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  fixture = await createFixture(directory, 'runs', { withCompanion: false, telegramOrigin: 'http://127.0.0.1:' + server.address().port });
});

after(async () => {
  try { await fixture?.close(); }
  finally {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
  }
});

// Execution goes through the run's own permission check. Empty input changes nothing: each write refuses it.
async function assertGroups(turn) {
  const missing = [];
  for (const [group, ids] of Object.entries(groups)) {
    for (const id of ids) {
      const { isError, content } = await turn.callRaw('execute_delegated_tool', { toolId: id, input: {} });
      // Reaching argument checking, or answering, proves the run may use the command.
      if (isError && !content[0].text.startsWith('[jini:invalid_command_arguments]')) missing.push(group + ': ' + id + ' ' + content[0].text.slice(0, 200));
    }
  }
  assert.deepEqual(missing, []);
  const invoke = (toolId, input = {}) => turn.call('execute_delegated_tool', { toolId, input });
  assert(Array.isArray((await invoke('schedule.overview')).schedules));
  assert(Array.isArray((await invoke('calendar.today')).rows));
  for (const id of ['email', 'web-search', 'weather', 'home-assistant']) {
    const plugin = await invoke('plugin.describe', { id });
    assert.equal(plugin.id, id);
  }
}

test('A phone run keeps every tool group', ['schedule.overview'], async () => {
  const { challenge } = await fixture.page.evaluate(async (credential) => {
    await window.difm.chat.saveSelection({ agentId: 'claude' });
    const request = (input) => window.difm.messaging.request({ id: 'telegram', ...input });
    await request({ action: 'connect', credential });
    return request({ action: 'pair' });
  }, credential);
  telegram.send('/pair ' + challenge.code);
  const paired = () => fixture.page.evaluate(() => window.difm.messaging.request({ id: 'telegram', action: 'status' }));
  for (let attempt = 0; !(await paired()).paired; attempt++) {
    assert(attempt < 60, 'The phone did not pair');
    await delay(250);
  }
  await fixture.phoneTurn(telegram.send, assertGroups);
});

test('A scheduled run keeps every tool group', ['schedule.run'], async () => {
  await fixture.scheduleTurn(assertGroups);
});
