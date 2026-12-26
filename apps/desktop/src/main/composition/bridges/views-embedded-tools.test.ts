import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createOfficeSession } from '@difm/notes-office';
import type { LiveDocumentSnapshot } from '@difm/contracts';
import { updateRunWorkspace, type DesktopRunScope } from '../../desktop-agent-turn-policy.ts';
import type { CommandCaller } from '../../commands/service.ts';
import { buildEmbeddedTools } from './views-embedded-tools.ts';

const id = '00000000-0000-4000-8000-000000000001';
const otherId = '00000000-0000-4000-8000-000000000002';
const item = { id, kind: 'Document', title: 'Budget', revision: 1, trashed: false };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((finish) => { resolve = finish; });
  return { promise, resolve };
}

function openingDocument() {
  const reading = deferred<void>();
  const ready = deferred<LiveDocumentSnapshot>();
  const abort = new AbortController();
  const scope: DesktopRunScope = { externalWritesAllowed: false, libraryChatId: 'chat',
    liveDocument: () => { reading.resolve(); return ready.promise; } };
  let current: DesktopRunScope | undefined = scope;
  const command = buildEmbeddedTools({
    scopeForRun: () => current, chatForRun: () => current?.libraryChatId,
    openOffice: () => undefined, officeSession: createOfficeSession(),
    editors: { officeItem: () => item, officeRequest: async () => item },
  } as unknown as Parameters<typeof buildEmbeddedTools>[0]).find(({ info }) => info.id === 'doc.open')!;
  const caller = { tool: { context: { principal: { id: 'desktop-operator' }, run: { id: 'run' }, signal: abort.signal } } } as CommandCaller;
  return { scope, abort, replaceRun: () => { current = { ...scope }; },
    open: () => command.prepare({ id }, caller).apply(), reading: reading.promise,
    confirm: () => ready.resolve({ html: "<p>Budget</p>", revision: 1, storedRevision: 1, dirty: false }) };
}

test('a confirmed Office editor activates only for the same live run and workspace', async () => {
  for (const scenario of ['workspace', 'replacement run', 'cancelled run', 'current run']) {
    const opening = openingDocument();
    const pending = opening.open();
    await opening.reading;
    if (scenario === 'workspace') updateRunWorkspace(opening.scope, { page: 'office-docs', recordId: otherId });
    if (scenario === 'replacement run') opening.replaceRun();
    if (scenario === 'cancelled run') opening.abort.abort();
    opening.confirm();
    if (scenario === 'current run') await pending;
    else await assert.rejects(pending, scenario);
    const active = scenario === 'workspace' ? otherId : scenario === 'current run' ? id : undefined;
    assert.equal(opening.scope.activeOfficeId, active, scenario);
  }
});
