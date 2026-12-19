import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createOfficeSession } from '@difm/notes-office';
import { bindChatPages } from './views-chat.ts';
import { updateRunWorkspace, type DesktopRunScope } from '../../desktop-agent-turn-policy.ts';
import { buildEmbeddedTools } from './views-embedded-tools.ts';

const chatId = '11000000-0000-4000-8000-000000000001';
const docId = '22000000-0000-4000-8000-000000000001';
const secondId = '22000000-0000-4000-8000-000000000002';
const runId = 'run-1';
function officeFixture(waitForOpen = async () => {}) {
  const controller = new AbortController();
  const { signal } = controller;
  const caller = { actor: 'agent', origin: 'ai-run', scope: chatId, turn: runId, signal,
    tool: { context: { run: { id: runId }, signal, principal: { id: 'desktop-operator' } } } } as never;
  const item = { id: docId, kind: 'Document', title: 'Team plan', quickNote: false, revision: 3, trashed: false, updated: 1, opened: 1 };
  const snapshot = { kind: 'Document', html: '<p>Live draft</p>', title: item.title, revision: 3, pending: 0, canUndo: false };
  const editors = {
    officeItem: (id: string) => {
      assert.ok(id === docId || id === secondId);
      return { ...item, id };
    },
    findOfficeItem: (id: string) => id === docId || id === secondId,
    officeRequest: async () => item,
    open: async ({ id }: { id: string }) => ({ block: { key: id }, snapshot }),
    selection: () => undefined,
    execute: () => assert.fail('A read must not write.'),
  };
  const officeSession = createOfficeSession();
  const base: DesktopRunScope = { externalWritesAllowed: false, libraryChatId: chatId, workspace: { page: 'chat' as const },
    liveDocument: async (request) => {
      if (request.type === 'read' && request.waitForEditor) await waitForOpen();
      return { revision: 3, storedRevision: 3, dirty: false, html: snapshot.html };
    } };
  let scope: DesktopRunScope | null = { ...base };
  // The previous fixture modeled an immutable copy on each lookup.
  /* The run scope is fixed at turn start: a lookup returns its original values, not earlier tools' mutations. */
  // Jini snapshots once at turn start and returns the same mutable object on later lookups.
  const scopeOf = () => scope;
  const views = { editors, officeSession, openPage: () => {},
    store: { get: () => ({ view: { saved: true, spec: { nodes: [] } }, conversationId: chatId }) },
    catalog: {}, templates: {}, records: {}, report: () => {} };
  const pages = bindChatPages({ scopeOf, library: {} as never, views: views as never });
  const tools = buildEmbeddedTools({ ...pages, editors, officeSession } as never);
  const tool = (id: string) => tools.find((entry) => entry.info.id === id)!;

  return {
    tool, caller, readScope: () => pages.scopeForRun(runId),
    select: (id: string) => updateRunWorkspace(scope!, { page: 'office-docs', recordId: id }),
    retire: () => { scope = null; },
    cancel: () => { controller.abort(); scope = null; },
    replace: () => { scope = { ...base }; },
  };
}

test('doc.open makes the opened document the active one for a following doc.read in the same run', async () => {
  const { tool, caller } = officeFixture();
  await tool('doc.open').prepare({ id: docId }, caller).apply();
  const read = await tool('doc.read').prepare({}, caller).apply();

  assert.equal((read.output as { id: string }).id, docId);
  assert.match(JSON.stringify(read.output), /Live draft/u);
});

test('F07 follows the latest workspace selection', async () => {
  const { tool, caller, select } = officeFixture();
  await tool('doc.open').prepare({ id: docId }, caller).apply();
  select(secondId);
  const read = await tool('doc.read').prepare({}, caller).apply();
  assert.equal((read.output as { id: string }).id, secondId);
});

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

test('F07 preserves a workspace selection made while an editor opens', async () => {
  const waiting = deferred();
  const ready = deferred();
  const { tool, caller, select } = officeFixture(() => {
    waiting.resolve();
    return ready.promise;
  });
  const opening = tool('doc.open').prepare({ id: docId }, caller).apply();
  await waiting.promise;
  select(secondId);
  ready.resolve();
  await opening;
  const read = await tool('doc.read').prepare({}, caller).apply();
  assert.equal((read.output as { id: string }).id, secondId);
});

for (const terminal of ['retire', 'cancel'] as const) {
  test('F06 keeps Office state scoped to a run on ' + terminal, async () => {
    const fixture = officeFixture();
    await fixture.tool('doc.open').prepare({ id: docId }, fixture.caller).apply();
    fixture[terminal]();
    fixture.replace();
    assert.equal(fixture.readScope()?.activeOfficeId, undefined);
  });
}
