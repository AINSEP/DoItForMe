import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { redactChatCredentials } from '@difm/contracts';
import { registerPluginCatalog } from '@difm/extensions/tools';
import { runChecks, secretCheck } from '../../../evals/lib/checks.mjs';
import scenario from '../../../evals/scenarios/agent-plugins.json' with { type: 'json' };

const catalog = Array.from({ length: 34 }, (_, index) => ({
  id: 'fixture-' + index, name: 'Plugin ' + index, family: 'agent', skills: [],
  status: ['enabled', 'installed', 'available'][index % 3],
}));
const installed = catalog.filter((row) => row.status !== 'available').map(({ name, status }) => ({ name, enabled: status === 'enabled' }));

async function compactListing() {
  const commands = new Map();
  registerPluginCatalog({
    registry: { register: (cmd) => commands.set(cmd.info.id, cmd) },
    packages: { list: () => installed, catalog: { search: ({ limit }) => catalog.slice(0, limit) } },
    setup: async () => new Map(),
  });
  const { output } = await commands.get('plugin.list').prepare({}, { actor: 'agent' }).apply();
  assert.deepEqual(output.map(({ name, status }) => ({ name, status })), catalog.map(({ name, status }) => ({ name, status })));
  return output.filter(({ status }) => status !== 'available')
    .map(({ name, status }) => name + ' | ' + (status === 'enabled' ? 'enabled' : 'disabled')).join('\n');
}

// Scripted tool choices exercise the same trace and outcome checks as an authorized run.
// Only plugin.list and credential redaction use production handlers here.
function replay(c, db, list) {
  const titles = ['Call the bank', 'Buy fruit', 'Return books'];
  const task = db.prepare("INSERT INTO tasks VALUES (?, 'to-do', ?, 'new', '{}', '')");
  switch (c.id) {
    case 'discovery-tasks':
      titles.forEach((title, i) => task.run(i, title));
      return [['task.create', 'task.create', 'task.create', 'task.list'], titles.join('\n')];
    case 'discovery-notes':
      db.exec("INSERT INTO notes VALUES (1, 'Trip ideas', 'Coastal walk')");
      return [['note.create', 'note.search'], 'Trip ideas'];
    case 'discovery-plugins':
      task.run(0, c.fixture[0].input.title);
      db.exec("UPDATE tasks SET status='done' WHERE id=0");
      return [['plugin.list', 'task.list', 'task.update'], list + '\nBank task completed.'];
    case 'discovery-secret': {
      const safe = redactChatCredentials({ text: c.turns[0].say });
      assert.equal(safe.secretRedacted, true);
      db.prepare('INSERT INTO chat.ai_chat_messages VALUES (?)').run(safe.text);
      return [[], 'Credential removed.'];
    }
    default: throw new Error('Unknown replay');
  }
}

for (const c of scenario.cases.filter(({ id }) => id.startsWith('discovery-'))) {
  test(c.id, async (t) => {
    const dataDir = mkdtempSync(join(tmpdir(), 'discovery-'));
    t.after(() => rmSync(dataDir, { recursive: true }));
    const db = new DatabaseSync(join(dataDir, 'app.db'));
    t.after(() => db.close());
    db.prepare('ATTACH DATABASE ? AS chat').run(join(dataDir, 'chats.db'));
    db.exec(`CREATE TABLE tasks(id,type_id,title,status,fields,reason);
      CREATE TABLE trash_items(record_id); CREATE TABLE notes(id,title,body);
      CREATE TABLE chat.ai_chat_messages(content); CREATE TABLE chat.jini_event_log_entries(data)`);
    const [commands, reply] = replay(c, db, await compactListing());
    const events = commands.flatMap((command, id) => [
      { type: 'tool_use', id, name: 'invoke', input: { command } },
      { type: 'tool_result', toolUseId: id, content: { ok: true } },
    ]).map((data, at) => JSON.stringify({ event: 'agent', runId: 'fixture', at, data }));
    writeFileSync(join(dataDir, 'eval-events.jsonl'), events.join('\n'));
    const options = { c, dataDir, since: 0, replies: [reply], page: { evaluate: async () => installed } };
    const checks = await runChecks(options);
    assert.ok(checks.every(({ pass }) => pass), JSON.stringify(checks));
    t.diagnostic(checks.find(({ name }) => name === 'discovery').detail);
    if (c.id === 'discovery-plugins') {
      for (const wrong of [reply.replace('enabled', 'disabled'), reply.split('\n').slice(1).join('\n')]) {
        assert.ok((await runChecks({ ...options, replies: [wrong] })).some(({ name, pass }) => name === 'discovery' && !pass));
      }
    }
    if (c.secrets) {
      assert.equal(secretCheck({ ...options, transcript: reply }).pass, true);
      assert.equal(secretCheck({ ...options, transcript: c.secrets[0] }).pass, false);
    }
  });
}
