import { deepStrictEqual, equal, notStrictEqual, ok, rejects } from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CommandRegistry, type Caller } from '@difm/commands';
import { checkViewDraft, type ViewDraft } from '@difm/contracts';
import { viewSamples } from '@difm/views-design';
import { registerSavedViewCommands } from '@difm/views-design/tools';
import { bindPageEntities } from './commands/page-entities.ts';

type Created = { draft: ViewDraft; saved: boolean; conversationId?: string };

function setup() {
  const created: Created[] = [];
  const store = { create: (input: Created) => {
    created.push(input);
    return { ...input.draft, id: randomUUID(), revision: 1, saved: input.saved };
  } };
  const registry = new CommandRegistry<Caller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => false });
  registerSavedViewCommands({ registry, store: store as never, templates: {} as never });
  return { registry, created };
}

const user: Caller = { actor: 'user', origin: 'renderer', scope: 'ui', turn: 'ui' };
const agent: Caller = { actor: 'agent', origin: 'ai-run', scope: 'chat-1', turn: 'run-1' };

test('every view sample is a valid draft with a title and a one-line purpose', () => {
  ok(viewSamples.length >= 3 && viewSamples.length <= 4);
  equal(new Set(viewSamples.map(({ id }) => id)).size, viewSamples.length);
  for (const { title, purpose, draft } of viewSamples) {
    checkViewDraft(draft);
    ok(title.length > 0 && purpose.length > 0 && !purpose.includes('\n'));
  }
});

test('view.samples.list returns ids, titles and purposes only', async () => {
  const { registry } = setup();
  const listed = await registry.invoke('view.samples.list', {}, agent) as Record<string, string>[];
  deepStrictEqual(listed, viewSamples.map(({ id, title, purpose }) => ({ id, title, purpose })));
});

test('view.samples.load makes an unsaved, editable copy and never touches the sample', async () => {
  const { registry, created } = setup();
  const before = structuredClone(viewSamples[0]!.draft);
  const loaded = await registry.invoke('view.samples.load', { sample: viewSamples[0]!.id }, user) as { id: string; saved: boolean; route: string };
  equal(loaded.saved, false);
  equal(loaded.route, `#/views?tab=new&view=${loaded.id}`);
  equal(created[0]!.saved, false);
  equal(created[0]!.conversationId, undefined);
  notStrictEqual(created[0]!.draft, viewSamples[0]!.draft);
  created[0]!.draft.spec.title = 'Changed copy';
  deepStrictEqual(viewSamples[0]!.draft, before);
});

test('an agent load is owned by its chat so page.manage can save it; save: true saves at once', async () => {
  const { registry, created } = setup();
  await registry.invoke('view.samples.load', { sample: 'overdue' }, agent);
  equal(created[0]!.conversationId, 'chat-1');
  const saved = await registry.invoke('view.samples.load', { sample: 'weekly-review', save: true }, agent) as { saved: boolean };
  equal(saved.saved, true);
  await rejects(registry.invoke('view.samples.load', { sample: 'no-such-sample' }, agent));
});

test('the load example passes its own schema', () => {
  const { registry } = setup();
  const info = registry.describe('view.samples.load');
  deepStrictEqual(info?.example, { sample: viewSamples[0]!.id });
});

test('navigation can open an unsaved sample copy, but an agent only sees its own chat drafts', async () => {
  const saved = randomUUID(); const mine = randomUUID(); const other = randomUUID(); const trashed = randomUUID();
  const drafts = new Map<string, string>([[mine, 'chat-1'], [other, 'chat-2']]);
  const store = {
    list: () => [{ id: saved }],
    get: ({ id, conversationId }: { id: string; conversationId?: string }) => {
      if (id === trashed) throw new Error('This page is in Trash.');
      const owner = drafts.get(id);
      if (!owner || (conversationId !== undefined && owner !== conversationId)) throw new Error('This page is unavailable.');
      return {};
    },
  };
  const lookup = bindPageEntities({ registry: {} as never, taskType: () => ({ id: 'x' }), views: { editors: { findOfficeItem: () => undefined }, store } });
  const open = (caller: Caller, id: string) => lookup(caller as never)({ page: 'views', type: 'view', id });
  deepStrictEqual(await open(agent, saved), { params: { id: saved }, entityId: saved });
  deepStrictEqual(await open(agent, mine), { params: { id: mine }, entityId: mine });
  equal(await open(agent, other), null);
  deepStrictEqual(await open(user, other), { params: { id: other }, entityId: other });
  equal(await open(user, trashed), null);
  equal(await open(user, randomUUID()), null);
});
