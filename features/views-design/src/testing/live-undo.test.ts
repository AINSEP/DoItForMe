import assert from 'node:assert/strict';
import { test } from 'node:test';
import { embeddedEdits } from '../tools/views/embedded-tools.ts';

const officeId = '11111111-1111-4111-8111-111111111111';

// The open editor counts its own revisions (7); the stored document is at 3, or 4 once saved.
function fixture({ dirty, owned }: { dirty: boolean; owned: boolean }) {
  let stored = 3;
  const calls: string[] = [];
  const snapshot = () => ({ kind: 'Document', html: '<p></p>', revision: stored, pending: 0, canUndo: true });
  const scope = {
    libraryChatId: 'chat', activeOfficeId: officeId,
    liveDocument: async () => ({ html: '<p>Open</p>', revision: 7, storedRevision: stored, dirty }),
    saveLiveDocument: async () => { calls.push('save'); stored += 1; return stored; },
  };
  const ports = { scopeForRun: () => scope, scopedCommand: (spec: unknown) => spec,
    officeSession: { ownsDraft: () => owned },
    editors: {
      officeItem: () => ({ kind: 'Document', trashed: false, title: 'Item' }),
      findOfficeItem: () => ({}),
      open: async () => ({ block: { key: 'doc' }, snapshot: snapshot() }),
      execute: async ({ revision }: { revision: number }) => {
        calls.push(`undo ${revision}`);
        stored += 1;
        return snapshot();
      },
    } };
  const command = embeddedEdits(ports as never, 'Document')('doc.undo', 'Undo.') as unknown as {
    run(input: unknown): Promise<unknown>;
  };
  return { calls, undo: (revision: number) => command.run({ runId: 'run', signal: new AbortController().signal,
    data: { officeId, revision } }) };
}

test('doc.undo saves this run’s unsaved changes first, then takes them back', async () => {
  const { calls, undo } = fixture({ dirty: true, owned: true });
  await undo(7);
  assert.deepEqual(calls, ['save', 'undo 4']);
});

test('doc.undo refuses when the open document has someone else’s unsaved changes', async () => {
  const { calls, undo } = fixture({ dirty: true, owned: false });
  await assert.rejects(undo(3), /Ask the owner to save them before undoing/u);
  assert.deepEqual(calls, []);
});

test('doc.undo accepts the revision an open, saved document reports', async () => {
  const { calls, undo } = fixture({ dirty: false, owned: false });
  await undo(7);
  assert.deepEqual(calls, ['undo 3']);
});
