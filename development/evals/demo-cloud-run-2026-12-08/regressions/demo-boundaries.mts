import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAgentPageDestination } from '../../../../packages/contracts/src/agent-page-route.ts';
import { officeExportAction } from '../../../../features/notes-office/src/tools/office-export.ts';
import { exportChatDocument, saveChatDocument } from '../../../../features/views-design/src/tools/views/embedded-tools.ts';

const id = '25000000-0000-4000-8000-000000000001';

test('the chat renderer accepts the exact Action Item evidence and retry-history routes', () => {
  assert.equal(isAgentPageDestination(`action-items?item=${id}&view=evidence`), true);
  assert.equal(isAgentPageDestination(`action-items?item=${id}`), true);
  assert.equal(isAgentPageDestination(`action-items?item=${id}&view=unknown`), false);
  assert.equal(isAgentPageDestination('action-items?item=not-a-uuid&view=evidence'), false);
  assert.equal(isAgentPageDestination('schedules?run=123'), true);
  assert.equal(isAgentPageDestination('schedules?run=-1'), false);
});

test('generic Office export cannot stage Library bytes while suggestions remain', async () => {
  let pendingSuggestions = 1;
  let saves = 0;
  const action = officeExportAction({
    check: () => {},
    read: async () => ({ file: 'accepted bytes', pendingSuggestions, validateRevision: () => {} }),
    save: async (file, _chat, validate) => {
      validate();
      saves++;
      return { file };
    },
  });
  const caller = { actor: 'agent', chatScope: { libraryChatId: id } } as const;
  const input = { id, revision: 2, format: 'pdf' } as const;
  await assert.rejects(action.apply(input, caller), /review pending suggestions/u);
  assert.equal(saves, 0);
  pendingSuggestions = 0;
  assert.deepEqual(await action.apply(input, caller), { file: 'accepted bytes', pendingSuggestions: 0 });
  assert.equal(saves, 1);
});

test('Doc export refuses a pending revision instead of reporting an applied export', async () => {
  const snapshot = { title: 'Fixture doc', kind: 'Document', revision: 2, pending: 1 };
  const ports = {
    editors: {
      officeItem: () => ({ kind: 'Document', trashed: false }),
      open: async () => ({ block: { key: 'Office:' + id }, snapshot }),
      pendingEdits: () => ['unaccepted change'],
      execute: () => assert.fail('Must not accept an earlier suggestion during save'),
      exportFile: () => assert.fail('Must not render a pending document'),
    },
    saveExports: () => assert.fail('Must not save a pending document'),
  } as unknown as Parameters<typeof exportChatDocument>[0];
  await assert.rejects(exportChatDocument(ports, { officeId: id, format: 'pdf' },
    { libraryChatId: id }, new AbortController().signal), /review pending suggestions/u);
  await assert.rejects(saveChatDocument(ports, { officeId: id, revision: 2 },
    { libraryChatId: id }, new AbortController().signal), /review existing pending suggestions/u);
});

test('the workbook fixture closes a visible dock before reopening for owner export', async () => {
  const { reopenWorkbookForExport } = await import('../../../../evals/lib/demo/workbook.mjs');
  for (const dockOpen of [true, false]) {
    const events: string[] = [];
    const page = {
      locator: () => ({
        isVisible: async () => dockOpen,
        getByRole: (_role, { name }) => ({ click: async () => { events.push(name); } }),
        waitFor: async ({ state }) => { events.push(state); },
      }),
    };
    await reopenWorkbookForExport(page, async () => { events.push('reload'); });
    assert.deepEqual(events, dockOpen ? ['Close assistant', 'hidden', 'reload'] : ['reload']);
  }
});

test('legacy navigation query allows a tab but not arbitrary URL parameters', async () => {
  const { navigationInput } = await import('../../../../apps/desktop/src/main/commands/navigation.ts');
  const { z } = await import('zod');
  const schema = z.toJSONSchema(navigationInput, { io: 'input' });
  assert.deepEqual(Object.keys(schema.properties?.query?.properties ?? {}), ['tab']);
  assert.equal(schema.properties?.query?.additionalProperties, false);
  assert.match(schema.properties?.page?.description ?? '', /Exact page ID/u);
  for (const input of [
    { page: 'memory' },
    { page: 'slides', item: id },
    { page: 'tasks-to-do', entity: { type: 'task', id } },
    { page: 'library', tab: 'documents' },
    { page: 'library', query: { tab: 'documents' } },
  ]) assert.equal(navigationInput.safeParse(input).success, true, JSON.stringify(input));
  for (const query of [{ id }, { task: id }, { view: id }, { folder: id }]) {
    assert.equal(navigationInput.safeParse({ page: 'slides', query }).success, false);
  }
});

test('both workbook surfaces wait for the reopened editor and XLSX action before downloading', async () => {
  const { reopenWorkbookForExport, downloadReopenedWorkbook } = await import('../../../../evals/lib/demo/workbook.mjs');
  for (const dockOpen of [false, true]) {
    const events: string[] = [];
    const download = {};
    const page = {
      locator: (selector: string) => selector === '.difm-sheet-actions' ? {
        getByRole: (_role: string, { name }: { name: string }) => name === 'Export workbook' ? {
          click: async ({ timeout }: { timeout: number }) => {
            assert.ok(timeout > 8_000);
            assert.equal(events.at(-1), 'reload');
            events.push('toolbar');
          },
        } : {
          waitFor: async () => { assert.equal(events.at(-1), 'toolbar'); events.push('ready'); },
          click: async () => { assert.equal(events.at(-1), 'download listener'); events.push('xlsx'); },
        },
      } : {
        isVisible: async () => dockOpen,
        getByRole: () => ({ click: async () => { events.push('close'); } }),
        waitFor: async () => { events.push('hidden'); },
      },
      waitForEvent: async (event: string) => {
        assert.equal(event, 'download');
        assert.equal(events.at(-1), 'ready');
        events.push('download listener');
        return download;
      },
    };
    await reopenWorkbookForExport(page, async () => { events.push('reload'); });
    assert.equal(await downloadReopenedWorkbook(page), download);
    assert.deepEqual(events, [...(dockOpen ? ['close', 'hidden'] : []), 'reload', 'toolbar', 'ready', 'download listener', 'xlsx']);
  }
});

test('the three recorded first guesses dispatch the exact deck, task and Memory destinations', async () => {
  const { registerNavigation } = await import('../../../../apps/desktop/src/main/commands/navigation.ts');
  const { operation } = await import('../../../../apps/desktop/src/main/commands/mcp.ts');
  const { DIFM_PANELS } = await import('@difm/contracts');
  const { CommandRegistry } = await import('../../../../packages/commands/dist/index.js');
  const { randomUUID } = await import('node:crypto');
  const deck = '22000000-0000-4000-8000-000000000001';
  const task = '26000000-0000-4000-8000-000000000001';
  const opened: string[] = [];
  const registry = new CommandRegistry({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => false });
  registerNavigation({
    commands: { registry } as unknown as Parameters<typeof registerNavigation>[0]['commands'],
    panels: () => DIFM_PANELS,
    lookupEntity: () => ({ type, id }) => (type === 'deck' && id === deck || type === 'task' && id === task) ? { params: { id } } : null,
  });
  const published = registry.describe('navigation.open')?.inputSchema;
  assert.deepEqual(Object.keys(published?.properties ?? {}), ['page', 'item', 'tab']);
  for (const [i, input] of [{ item: deck }, { item: { type: 'task', id: task } }, { page: 'memory' }, { page: '  MeMoRy ' }].entries()) {
    const envelope = i === 2 ? { command: 'navigation.open', ...input } : { command: 'navigation.open', input };
    const call = operation.parse(envelope);
    const result = await registry.invoke(call.command, call.input, { actor: 'agent', origin: 'ai-run', scope: 'fixture',
      turn: randomUUID(), chatScope: { externalWritesAllowed: false, openPage: (page: string) => opened.push(page) } });
    assert.equal((result as { ok: boolean }).ok, true);
  }
  assert.deepEqual(opened, ['slides/' + deck, 'tasks?task=' + task, 'memory', 'memory']);
});

test('related commands normalize one natural guess and return a worked retry for invalid input', async () => {
  const { normalizeCommandInput } = await import('../../../../apps/desktop/src/main/commands/aliases.ts');
  const { recoverCommandInput } = await import('../../../../apps/desktop/src/main/commands/mcp.ts');
  const { CommandRefusal } = await import('../../../../packages/commands/dist/index.js');
  const expected = [
    ['task.open', { taskId: id }, { id }],
    ['deck.open', { deckId: id }, { id }],
    ['pdf.open', { fileId: 'LIB:' + id }, { id }],
    ['files.open', { item: 'library:' + id }, { key: 'library:' + id }],
    ['memory.search', { text: 'packing preference' }, { query: 'packing preference' }],
  ] as const;
  for (const [command, input, normalized] of expected) {
    assert.deepEqual(normalizeCommandInput(command, input), normalized);
    const recovery = recoverCommandInput(command, new CommandRefusal('INPUT'));
    assert.equal(recovery?.status, 'invalid');
    assert.equal(recovery?.example.command, command);
    assert.match(recovery?.message ?? '', /Worked example/u);
  }
});
