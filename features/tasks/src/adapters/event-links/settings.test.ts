import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventLinkTarget } from '../../core/event-links/settings.ts';
import { bindEventLinkSettings } from './settings.ts';

void test('only task types an event can fill are offered, and the others are refused with the fields named', async () => {
  const targets = [
    eventLinkTarget({ id: 'to-do', name: 'To-dos', fields: [{ key: 'priority', label: 'Priority' }] }),
    eventLinkTarget({ id: 'job', name: 'Applications', fields: [{ key: 'company', label: 'Company', required: true }] }),
    eventLinkTarget({ id: 'ticket', name: 'Tickets', fields: [{ key: 'priority', label: 'Priority', required: true }] }),
  ];
  const added: string[] = [];
  const settings = bindEventLinkSettings({ targets: () => targets, newId: () => 'link', changed: () => {}, address: () => '',
    unavailable: () => false, links: { list: () => [], add: (id: string) => { added.push(id); } } as never,
    events: { attention: () => [] } as never, vault: { create: async () => {} } as never });
  assert.deepEqual((await settings.overview(true)).targets.map(({ id }) => id), ['to-do', 'ticket']);
  const create = (targetId: string, priority?: 'high') => settings.create(
    { name: 'Hook', profile: 'github', targetId, priority, fields: { title: 'title', fallbackTitle: 'Event' } });
  await assert.rejects(create('job'), /Company/u);
  await assert.rejects(create('ticket'), /requires a priority/u);
  assert.deepEqual(added, []);
  await create('ticket', 'high');
  assert.deepEqual(added, ['link']);
});
