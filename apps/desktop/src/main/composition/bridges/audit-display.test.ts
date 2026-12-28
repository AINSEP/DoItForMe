import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ActionAudit, ActivityRow } from '@difm/contracts';
import { displayAuditRows } from './audit-display.ts';

type Ports = Parameters<typeof displayAuditRows>[0];

function ports({ listChats }: { listChats: () => Promise<unknown> }, seen: unknown[] = []): Ports {
  const links: Record<string, { conversationId: string; messageId: string }> = {
    'task-run': { conversationId: 'c1', messageId: 'm1' },
    'chat-run': { conversationId: 'c 2', messageId: 'm2' },
    'gone-run': { conversationId: 'deleted', messageId: 'm3' },
  };
  return {
    registry: { describe: (id: string) => id === 'files.trash' ? { description: 'Move a file to Trash.\nUse when: asked.' } : undefined },
    tasks: { summaryForRun: (id: string) => id === 'task-run' ? { id: 't/1', title: 'Plan the launch' } : undefined },
    packages: { list: () => [{ id: 'plug-1', name: 'Calendar helper' }] },
    mcp: { catalog: ({ id }: { id: string }) => id === 'mcp-1' ? { source: { config: { label: 'My tracker' } } } : undefined },
    conversations: { list: listChats },
    runs: { link: (id: string) => links[id] },
    diagnostics: { record: (entry: unknown) => { seen.push(entry); } },
  } as unknown as Ports;
}

const action = (mode: ActionAudit['mode'], target: string, runId = 'none'): ActionAudit =>
  ({ at: 0, runId, mode, target, operation: 'files.trash', outcome: 'completed' });
const activity = (runId: string, tool = 'files.trash') => ({ runId, tool }) as ActivityRow;

test('audit rows get the names of their targets, operations, chats and tasks', async () => {
  const display = displayAuditRows(ports({ listChats: async () => [{ id: 'c 2', title: 'Morning chat' }] }));
  const rows = await display.actions([
    action('plugin', 'plug-1', 'task-run'), action('plugin', 'mcp-1', 'chat-run'), action('plugin', 'removed', 'gone-run'),
    action('browser-tab', 'https://shop.example.com:8443'), action('browser-tab', 'not an origin'), action('computer', 'Notes'),
  ]);
  assert.deepEqual(rows.map(({ targetName }) => targetName),
    ['Calendar helper', 'My tracker', undefined, 'shop.example.com', undefined, 'Notes']);
  assert.equal(rows[0]!.operationLabel, 'Move a file to Trash.');
  assert.deepEqual(rows.slice(0, 4).map(({ runDisplay }) => runDisplay), [
    { title: 'Plan the launch', href: '#/tasks/t%2F1' },
    { title: 'Morning chat', href: '#/chat?conversation=c%202&message=m2' },
    undefined,
    undefined,
  ]);
  const [known, unknown] = await display.activity([activity('chat-run'), activity('none', 'vendor.unlisted')]);
  assert.deepEqual([known!.operationLabel, known!.runDisplay?.title], ['Move a file to Trash.', 'Morning chat']);
  assert.deepEqual([unknown!.operationLabel, unknown!.runDisplay], [undefined, undefined]);
});

test('unreadable chat titles are reported and leave the other names in place', async () => {
  const seen: unknown[] = [];
  const failure = new Error('history unavailable');
  const display = displayAuditRows(ports({ listChats: () => { throw failure; } }, seen));
  const rows = await display.activity([activity('task-run'), activity('chat-run')]);
  assert.deepEqual(rows.map(({ runDisplay }) => runDisplay?.title), ['Plan the launch', undefined]);
  assert.deepEqual(seen, [{ operation: 'activity.readChatTitles', error: failure }]);
});
