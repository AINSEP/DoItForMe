import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actionItemHref, chatApprovalHref, chatMessageLink, DIFM_PANELS, isAgentPageDestination, notificationHash,
  phoneQueueHash, phoneRunHash, taskHash, workspacePanels } from '@difm/contracts';
import { calendarHash } from '@difm/contracts/calendar';
import { registerNavigation } from './navigation.ts';

const id = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';

function opener() {
  const definitions = new Map<string, { prepare: (input: unknown, caller: unknown) => { apply(): Promise<{ output: unknown }> } }>();
  const opened: string[] = [];
  registerNavigation({
    commands: { registry: { register: (definition: { info: { id: string } }) => definitions.set(definition.info.id, definition as never) },
      navigate: ({ page }: { page: string }) => opened.push(page) } as never,
    // The same list the app builds: built-in pages, Views, Custom and one page for each task type.
    panels: () => workspacePanels(DIFM_PANELS, [{ id: 'to-do', plural: 'To-dos', enabled: true }] as never, { saved: [], plugins: [] }),
    lookupEntity: () => async ({ id: record, type }) => ({ params: { id: record }, entityId: record,
      query: (type === 'calendar-event' ? { date: '2026-12-24' } : {}) as Record<string, string> }),
  });
  const open = async (input: unknown) => (await definitions.get('navigation.open')!.prepare(input, {}).apply()).output as Record<string, unknown>;
  return { open, opened };
}

function address(link: string) {
  const [path = '', query] = link.replace(/^#?\/?/u, '').split('?', 2);
  return { path, query: Object.fromEntries(new URLSearchParams(query)) };
}

/** Links the app builds for its own screens. The ones with a builder use it. */
const links = [
  '#/tasks?view=needs-you', phoneQueueHash, phoneRunHash(id), taskHash({ panel: 'stickies' }), taskHash({ panel: 'stickies', stickyId: id }),
  taskHash({ panel: 'references' }), taskHash({ layout: 'board' }), taskHash({ id }), taskHash({ status: 'done', offset: 50 }),
  taskHash({ typeId: 'to-do', typePage: true, layout: 'board' }), taskHash({ typeId: 'to-do' }),
  notificationHash({ target: { kind: 'task', id } }), notificationHash({ target: { kind: 'schedule-run', cursor: 12 } }),
  '#/dashboard?notification=' + encodeURIComponent('test:' + id),
  chatMessageLink({ conversationId: 'chat-1', messageId: 'reply-1' }), chatApprovalHref({ conversationId: 'chat-1', messageId: 'reply-1', cardId: id }),
  calendarHash('2026-12-24', 'event:' + id), actionItemHref(id),
  '#/custom?catalog=1', '#/custom?template=' + encodeURIComponent('difm-tracker/reading-list'),
  '#/views?tab=new', '#/views?tab=saved', '#/views?tab=new&view=' + id, '#/views?view=' + id,
  '#/playground?tab=canvas', '#/playground?tab=manual', '#/playground?tab=saved', '#/playground?tab=saved&chart=' + id,
  '#/schedules?tab=history', '#/schedules?tab=settings', '#/schedules?tab=watches', '#/schedules?run=12',
  '#/settings?tab=voice', '#/settings?tab=execution', '#/connectors?tab=external-mcp', '#/connectors?tab=always-allow',
  '#/plugins?tab=add', '#/agent-plugins?tab=add', '#/office-docs?id=' + id,
];

for (const link of links) {
  test('the page opener accepts the app link ' + link, async () => {
    const { open, opened } = opener();
    const result = await open({ page: link });
    assert.equal(result['ok'], true, JSON.stringify(result));
    assert.equal(opened.length, 1);
    assert.deepEqual(address(opened[0]!), address(link));
    assert.equal(isAgentPageDestination(opened[0]!.replace(/^\//u, '')), true, 'the window shows it');
  });
}

test('the page opener takes a view of a page as query values', async () => {
  const { open, opened } = opener();
  assert.equal((await open({ page: 'tasks', query: { view: 'needs-you', phoneRun: other } }))['ok'], true);
  assert.deepEqual(address(opened[0]!), { path: 'tasks', query: { view: 'needs-you', phoneRun: other } });
});

const refused: [string, unknown][] = [
  ['an unknown name', { page: 'tasks', query: { sort: 'name' } }],
  ['an unknown value', { page: 'tasks', query: { view: 'everything' } }],
  ['a value that is not an id', { page: 'tasks', query: { panel: 'stickies', sticky: '../secrets' } }],
  ['a record key given as a query value', { page: 'tasks', query: { task: id } }],
  ['a name another page reads', { page: 'memory', query: { panel: 'stickies' } }],
  ['the Stickies board on a type page', { page: 'tasks-to-do', query: { panel: 'stickies' } }],
  ['an unknown name in a link', { page: '#/custom?catalog=1&debug=1' }],
  ['a web address', { page: 'https://example.com/?view=needs-you' }],
];
for (const [what, input] of refused) {
  test('the page opener refuses ' + what, async () => {
    const { open, opened } = opener();
    assert.equal((await open(input))['ok'], false);
    assert.deepEqual(opened, []);
  });
}
