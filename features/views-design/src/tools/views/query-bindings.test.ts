import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatRunCaller, ViewDraft } from '@difm/contracts';
import { buildViewTools } from './tools.ts';

test('page.create reports bad built-in bindings before persisting the draft', async () => {
  const saved: ViewDraft[] = [];
  const ports = {
    chatForRun: () => 'chat',
    store: { create: ({ draft }: { draft: ViewDraft }) => {
      saved.push(draft);
      return { id: crypto.randomUUID(), revision: 1, spec: draft.spec };
    } },
  } as unknown as Parameters<typeof buildViewTools>[0];
  const tool = buildViewTools(ports).find(({ info }) => info.id === 'page.create')!;
  const caller = {
    actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'run',
    tool: { context: { principal: { id: 'desktop-operator' }, run: { id: 'run' }, signal: new AbortController().signal } },
  } as ChatRunCaller;
  const draft = (command: string, args: object, select: string[]) => ({
    spec: { title: 'Open tasks', root: 'list', nodes: [{ id: 'list', component: 'DataTable', props: { title: 'Tasks', columns: ['Title'] } }] },
    bindings: [{ node: 'list', slot: 'rows', source: { kind: 'query', command, args }, select, refresh: { mode: 'onOpen' } }],
    params: {},
  });
  const create = async (input: unknown) => tool.prepare(input, caller).apply();
  await assert.rejects(create(draft('missing.list', {}, [])), /bindings\.0\.source\.command/u);
  await assert.rejects(create(draft('tasks.list', { status: 'waiting' }, [])), /list\.rows.*waiting-on-you.*open.*status/su);
  await assert.rejects(create(draft('tasks.list', { format: 'table' }, ['entries'])), /list\.rows.*binding path/su);
  await assert.rejects(create(draft('tasks.list', {}, [])), /list\.rows.*compatible with this slot/su);
  assert.equal(saved.length, 0);
  await create(draft('tasks.list', { format: 'table', status: 'open', fields: ['title'] }, ['rows']));
  assert.equal(saved.length, 1);
  await create({
    ...draft('tasks.list', {}, []),
    spec: { title: 'A custom field', root: 'stat', nodes: [{ id: 'stat', component: 'Stat', props: { label: 'Detail' } }] },
    bindings: [{ node: 'stat', slot: 'value', source: { kind: 'query', command: 'tasks.list' }, select: [0, 'fields', 'contact-status'], refresh: { mode: 'onOpen' } }],
  });
  assert.equal(saved.length, 2);
});

test('page.create accepts bindings that real results can fill and refuses rows the query limit rules out', async () => {
  const ports = {
    chatForRun: () => 'chat',
    records: { query: () => ({}), get: () => ({ fields: [{ id: 'signed', type: 'text' }] }) },
    store: { create: ({ draft }: { draft: ViewDraft }) => ({ id: crypto.randomUUID(), revision: 1, spec: draft.spec }) },
  } as unknown as Parameters<typeof buildViewTools>[0];
  const tool = buildViewTools(ports).find(({ info }) => info.id === 'page.create')!;
  const caller = {
    actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'run',
    tool: { context: { principal: { id: 'desktop-operator' }, run: { id: 'run' }, signal: new AbortController().signal } },
  } as ChatRunCaller;
  const create = async (component: 'Stat' | 'DateTime', command: string, args: object, select: (string | number)[]) =>
    tool.prepare({
      spec: { title: 'Page', root: 'item', nodes: [{ id: 'item', component, props: component === 'Stat' ? { label: 'Detail' } : {} }] },
      bindings: [{ node: 'item', slot: 'value', source: { kind: 'query', command, args }, select, refresh: { mode: 'onOpen' } }],
      params: {},
    }, caller).apply();

  await create('Stat', 'tasks.list', {}, [0, 'waitsFor', 1, 'title']);
  await create('DateTime', 'tasks.list', {}, [3, 'fields', 'renewal-date']);
  await create('DateTime', 'record.query', { collection: '@contracts' }, ['rows', 2, 'values', 'signed']);
  await create('Stat', 'tasks.list', { limit: 2 }, [1, 'title']);
  await assert.rejects(create('Stat', 'tasks.list', { limit: 1 }, [1, 'title']), /within the query limit/u);
  await assert.rejects(create('DateTime', 'tasks.list', {}, [0, 'title']), /compatible with this slot/u);
});
