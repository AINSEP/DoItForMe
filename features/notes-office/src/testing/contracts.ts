import assert from 'node:assert/strict';
import type { DraftRevision, OfficeSession } from '@difm/contracts';

export async function runOfficeSessionContractTests(factory: () => OfficeSession<AbortSignal>) {
  const session = factory();
  const run = {};
  const address = { id: '12345678-1234-4123-8123-123456789012' };
  const clean: DraftRevision = { revision: 1, storedRevision: 1, dirty: false };
  const draft: DraftRevision = { revision: 2, storedRevision: 1, dirty: true };
  assert.equal(session.ownsDraft(run, address, draft), false);
  session.recordDraft(run, address, clean, draft);
  assert.equal(session.ownsDraft(run, address, draft), true);
  assert.equal(session.ownsDraft({}, address, draft), false);
  assert.equal(session.ownsDraft(run, { ...address, node: 'other' }, draft), false);
  session.recordDraft(run, address, { ...draft, revision: 3 }, { ...draft, revision: 4 });
  assert.equal(session.ownsDraft(run, address, { ...draft, revision: 4 }), false);
  const steps: string[] = [];
  const input = { navigate: () => { steps.push('navigate'); }, activate: () => { steps.push('activate'); }, documentId: address.id,
    waitForDocument: async () => { steps.push('ready'); return clean; }, signal: new AbortController().signal };
  await session.open(input);
  assert.deepEqual(steps, ['navigate', 'ready', 'activate']);
  await assert.rejects(session.open({ ...input, signal: AbortSignal.abort() }));
}
