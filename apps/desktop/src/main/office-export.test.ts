import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { ToolInputError } from '@jini-ai/core';
import { CommandRefusal, CommandRegistry, StaleInverseError } from '@difm/commands';
import type { CommandCaller } from './commands/service.ts';
import { bindViewEditors } from './composition/bridges/views-documents.ts';

const saved = '00000000-0000-4000-8000-000000000002';
const cast = <T>(value: unknown) => value as T;
type Moment = { beforeSave?: () => unknown };

function host(t: TestContext) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE notes (id TEXT, title TEXT, updated_at INTEGER); CREATE TABLE desktop_library_documents (id TEXT, title TEXT, body TEXT)');
  const stored: { name: string; text: string }[] = [];
  const moment: Moment = {};
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => true });
  const sources = {
    files: { stageBytes: ({ name, bytes }: { name: string; bytes: Uint8Array }) => ({ name, bytes }) },
    library: { save: async ({ name, stage, validate }: { name: string; validate: () => void; stage: (input: { name: string }) => { bytes: Uint8Array } }) => {
      const { bytes } = stage({ name });
      await moment.beforeSave?.();
      validate();
      stored.push({ name, text: new TextDecoder().decode(bytes) });
      return { id: saved, name };
    } },
    notes: {}, officeDocuments: {}, findLibraryItem: () => undefined,
  };
  const { editors } = bindViewEditors(cast({ registry, sources, db, changed: () => {}, store: {} }));
  const item = editors.createDocument('Lease', '');
  const { id } = item;
  const trash = () => editors.officeRequest({ type: 'trash', id, revision: editors.officeItem(id).revision, trashed: true });
  const edit = async (html: string, review = false) => {
    const { state } = await editors.open({ id });
    return editors.execute({ address: { id }, revision: state.revision, patch: { op: 'doc.edit', html, review } });
  };
  const exportAs = async (actor: 'user' | 'agent', input: { revision?: number; format?: string } = {}, caller: object = {}) => {
    const revision = input.revision ?? (await editors.open({ id })).state.revision;
    return registry.invoke('office.export', { id, format: 'md', ...input, revision },
      cast({ actor, origin: actor === 'user' ? 'renderer' : 'ai-run', scope: 'chat', turn: randomUUID(),
        chatScope: { libraryChatId: 'chat' }, ...caller })) as Promise<Record<string, unknown>>;
  };
  return { trash, stored, moment, edit, exportAs };
}

test('the assistant saves an accepted document into the Library', async (t) => {
  const { stored, edit, exportAs } = host(t);
  await edit('<p>Accepted terms</p>');
  assert.deepEqual(await exportAs('agent'),
    { name: 'Lease.md', reference: `LIB:${saved}`, page: `#/library/${saved}`, pendingSuggestions: 0 });
  assert.deepEqual(stored.map(({ name }) => name), ['Lease.md']);
  assert.match(stored[0]!.text, /Accepted terms/u);
});

test('pending suggestions refuse the assistant, while a person downloads the accepted text', async (t) => {
  const { stored, edit, exportAs } = host(t);
  await edit('<p>Accepted terms</p>');
  await edit('<p>Suggested terms</p>', true);
  await assert.rejects(exportAs('agent'),
    (error) => error instanceof ToolInputError && error.message === 'The owner must review pending suggestions before exporting.');
  assert.equal(stored.length, 0);
  const file = await exportAs('user') as { name: string; mime: string; bytes: Uint8Array };
  assert.deepEqual([file.name, file.mime], ['Lease.md', 'text/markdown;charset=utf-8']);
  const text = new TextDecoder().decode(file.bytes);
  assert.deepEqual([text.includes('Accepted terms'), text.includes('Suggested terms')], [true, false]);
});

test('the record, chat, Trash state and revision are checked again as the file is saved', async (t) => {
  const changes: [string, (opened: ReturnType<typeof host>, abort: AbortController) => unknown, RegExp][] = [
    ['trashed meanwhile', ({ trash }) => trash(), /Choose an active Office item/u],
    ['edited meanwhile', ({ edit }) => edit('<p>Newer</p>'), /The editor changed/u],
    ['chat stopped', (_opened, abort) => { abort.abort(); }, /aborted/u],
  ];
  for (const [name, change, refused] of changes) {
    await t.test(name, async (inner) => {
      const opened = host(inner);
      const abort = new AbortController();
      await opened.edit('<p>Accepted terms</p>');
      opened.moment.beforeSave = () => change(opened, abort);
      await assert.rejects(opened.exportAs('agent', {}, { signal: abort.signal }), refused);
      assert.equal(opened.stored.length, 0);
    });
  }
});

test('refusals keep their codes and texts', async (t) => {
  const { trash, edit, exportAs } = host(t);
  await edit('<p>Accepted terms</p>');
  await assert.rejects(exportAs('agent', {}, { chatScope: {} }),
    (error) => error instanceof CommandRefusal && error.code === 'INPUT' && error.reason === 'Office export requires an active chat.');
  await assert.rejects(exportAs('user', { revision: 9 }), (error) => error instanceof StaleInverseError);
  await assert.rejects(exportAs('user', { format: 'csv' }), { message: 'Choose an export format for this editor.' });
  await trash();
  await assert.rejects(exportAs('agent', { revision: 2 }), { message: 'Choose an active Office item.' });
});
