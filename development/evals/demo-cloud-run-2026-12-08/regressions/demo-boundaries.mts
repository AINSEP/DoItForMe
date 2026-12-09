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
