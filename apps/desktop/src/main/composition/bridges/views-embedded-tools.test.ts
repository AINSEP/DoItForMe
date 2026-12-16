import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createOfficeSession } from '@difm/notes-office';
import { bindChatPages } from './views-chat.ts';
import { buildEmbeddedTools } from './views-embedded-tools.ts';

const chatId = '11000000-0000-4000-8000-000000000001';
const docId = '22000000-0000-4000-8000-000000000001';
const runId = 'run-1';
const signal = new AbortController().signal;

const caller = { actor: 'agent', origin: 'ai-run', scope: chatId, turn: runId, signal,
  tool: { context: { run: { id: runId }, signal, principal: { id: 'desktop-operator' } } } } as never;

test('doc.open makes the opened document the active one for a following doc.read in the same run', async () => {
  const item = { id: docId, kind: 'Document', title: 'Team plan', quickNote: false, revision: 3, trashed: false, updated: 1, opened: 1 };
  const snapshot = { kind: 'Document', html: '<p>Live draft</p>', title: item.title, revision: 3, pending: 0, canUndo: false };
  const editors = {
    officeItem: (id: string) => { assert.equal(id, docId); return item; },
    findOfficeItem: (id: string) => id === docId,
    officeRequest: async () => item,
    open: async () => ({ block: { key: docId }, snapshot }),
    selection: () => undefined,
    execute: () => assert.fail('A read must not write.'),
  };
  const officeSession = createOfficeSession();
  const base = { externalWritesAllowed: false, libraryChatId: chatId, workspace: { page: 'chat' as const },
    liveDocument: async () => ({ revision: 3, storedRevision: 3, dirty: false, html: snapshot.html }) };
  // The run scope is fixed at turn start: a lookup returns its original values, not earlier tools' mutations.
  const scopeOf = () => ({ ...base });
  const views = { editors, officeSession, openPage: () => {},
    store: { get: () => ({ view: { saved: true, spec: { nodes: [] } }, conversationId: chatId }) },
    catalog: {}, templates: {}, records: {}, report: () => {} };
  const pages = bindChatPages({ scopeOf, library: {} as never, views: views as never });
  const tools = buildEmbeddedTools({ ...pages, editors, officeSession } as never);
  const tool = (id: string) => tools.find((entry) => entry.info.id === id)!;

  await tool('doc.open').prepare({ id: docId }, caller).apply();
  const read = await tool('doc.read').prepare({}, caller).apply();

  assert.equal((read.output as { id: string }).id, docId);
  assert.match(JSON.stringify(read.output), /Live draft/u);
});
