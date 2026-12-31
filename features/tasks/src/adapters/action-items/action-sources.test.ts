import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { CommandRefusal } from '@difm/commands';
import { sourceReference, type ChatRunCaller, type SourceRef } from '@difm/contracts';
import { buildActionTools } from '../../tools/action-sources.ts';
import { scopedRecordCommand } from '../../tools/shared.ts';
import { mayReadActionSource } from './source.ts';
import { bindWeeklyTasks } from './weekly.ts';
import { weeklyInput } from '../../core/weekly-tasks.ts';

test('a document reference permits only the chat that selected it', () => {
  const source = { kind: 'document', id: '85c89f22-db89-4d8e-9931-5166e4f5d7e0' } satisfies SourceRef;
  const scopeOf = ({ runId }: { runId: string }) => runId === 'same-chat-run'
    ? { libraryChatId: 'same-chat', documentRefs: [sourceReference(source)] }
    : { libraryChatId: 'other-chat', documentRefs: [] };
  const access = { source, scopeOf, pdfs: { isShared: () => false } };

  assert.equal(mayReadActionSource({ ...access, runId: 'same-chat-run' }), true);
  assert.equal(mayReadActionSource({ ...access, runId: 'other-chat-run' }), false);
});

const weeklyCommand = scopedRecordCommand({
  id: 'actionItems.weeklyTasks',
  description: 'Weekly review',
  input: weeklyInput,
  risk: 'read',
  run: () => assert.fail('Incomplete ranges should be rejected before execution.'),
});
const caller = { actor: 'agent', origin: 'ai-run', scope: 'synthetic', turn: 'weekly-test' } as const;

for (const [supplied, missing] of [['since', 'until'], ['until', 'since']] as const) {
  test(`weekly input names the missing ${missing} date during command validation`, () => {
    assert.throws(() => weeklyCommand.prepare({ [supplied]: '2026-12-18' }, caller), {
      name: 'Error',
      code: 'INPUT',
      message: `[INPUT] ${missing}: Provide both since and until, or omit both for the last seven UTC dates.`,
    } satisfies Partial<CommandRefusal>);
  });
}

test('weekly input accepts an inclusive UTC date range and defaults to seven UTC dates', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE tasks (id TEXT, title TEXT, type_id TEXT, status TEXT, updated_at TEXT);
    CREATE TABLE task_events (task_id TEXT, at TEXT, message TEXT);
    INSERT INTO tasks VALUES
      ('first', 'First day', 'type', 'done', '2026-12-13T00:00:00.000Z'),
      ('last', 'Last day', 'type', 'done', '2026-12-19T23:59:59.999Z'),
      ('outside', 'Following day', 'type', 'done', '2026-12-20T00:00:00.000Z');
    INSERT INTO task_events SELECT id, updated_at, 'Task created (done).' FROM tasks;
  `);
  const weekly = bindWeeklyTasks({
    db, now: () => Date.parse('2026-12-19T10:00:00.000Z'),
    review: { pendingPage: () => ({ items: [], truncated: false }) },
    forAssistant: (task) => task,
  });
  const explicit = weekly(weeklyInput.parse({ since: '2026-12-13', until: '2026-12-19' }));

  assert.deepEqual(explicit.done.map(({ id }) => id), ['last', 'first']);
  assert.deepEqual(weekly(weeklyInput.parse({})), explicit);
  assert.deepEqual(weekly(weeklyInput.parse({ since: '2026-12-19', until: '2026-12-19' })).done.map(({ id }) => id), ['last']);
});

test('weekly input says why a reversed or too long date range is refused', () => {
  for (const [since, until] of [['2026-12-19', '2026-12-18'], ['2026-11-01', '2026-12-19']] as const) {
    assert.throws(() => weeklyCommand.prepare({ since, until }, caller), {
      code: 'INPUT', message: '[INPUT] until: Choose a date window from 1 to 31 days.',
    } satisfies Partial<CommandRefusal>);
  }
});

test('weeklyTasks returns waiting tasks in chat when Action Items is disabled', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE tasks (id TEXT, title TEXT, type_id TEXT, status TEXT, updated_at TEXT);
    CREATE TABLE task_events (task_id TEXT, at TEXT, message TEXT);
    INSERT INTO tasks VALUES ('waiting', 'Review agenda', 'to-do', 'waiting-on-you', '2026-12-19T10:00:00.000Z');
  `);
  const review = { pendingPage: () => assert.fail('A disabled plugin must not load its review queue') };
  const weekly = bindWeeklyTasks({ db, now: () => Date.parse('2026-12-19T10:00:00.000Z'), review, forAssistant: (task) => task });
  const tool = buildActionTools({
    scopeOf: () => ({ libraryChatId: 'chat', documentRefs: [] }), enabled: () => false, allowed: () => false,
    read: async () => assert.fail('The weekly task report needs no source documents'),
    review: review as Parameters<typeof buildActionTools>[0]['review'], weekly,
  }).find(({ info }) => info.id === 'actionItems.weeklyTasks')!;
  const chat = { ...caller, tool: { context: { principal: { id: 'desktop-operator' }, run: { id: 'run' }, signal: new AbortController().signal } } } as ChatRunCaller;

  const { output } = await tool.prepare({}, chat).apply();
  assert.partialDeepStrictEqual(output, {
    done: [], waiting: [{ id: 'waiting', title: 'Review agenda', status: 'waiting-on-you' }],
    actionItems: [], actionItemsAvailable: false,
  });
});

test('document extraction explains that Action Items is off before reading or proposing', async () => {
  const tools = buildActionTools({
    scopeOf: () => ({ libraryChatId: 'chat', documentRefs: [] }), enabled: () => false, allowed: () => false,
    read: async () => assert.fail('Unexpected document read'), review: {} as never, weekly: () => assert.fail(),
  });
  const chat = { ...caller, tool: { context: { principal: { id: 'desktop-operator' }, run: { id: 'run' }, signal: new AbortController().signal } } } as ChatRunCaller;
  const source = { kind: 'document', id: '85c89f22-db89-4d8e-9931-5166e4f5d7e0' };
  const items = [{ title: 'Review agenda', quote: 'Review agenda', owner: null, dueDate: null, page: null }];
  for (const [id, input] of [['actionItems.readSource', { source }], ['actionItems.propose', { source, items }]] as const) {
    const tool = tools.find(({ info }) => info.id === id)!;
    const { output } = await tool.prepare(input, chat).apply();
    assert.partialDeepStrictEqual(output, { status: 'needs_plugin', continuation: { command: 'plugin.enable', input: { id: 'action-items', enabled: true } } });
    assert.match(String((output as { message: string }).message), /Action Items is off.*approval/u);
  }
});
