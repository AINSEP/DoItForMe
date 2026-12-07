import { jsonOutput, command } from './commands/actions.ts';
import type { DesktopRegistry } from './commands/service.ts';
import { liveRecord } from './trash/service.ts';
import type { DatabaseSync } from 'node:sqlite';
import type { Library } from '@difm/library-media';
import type { OfficeNotesReader } from '@difm/contracts';
import { z } from 'zod';
import { chatFileReference, maxChatFiles, type ChatReference } from '../contracts/chat-files.ts';
import { pdfMime } from './pdf/library.ts';
import { sqliteTransaction } from './sqlite-client.ts';

export const chatReferencesInput = z.strictObject({ conversationId: z.string().regex(/^[\w-]{1,80}$/u) });
const noteReference = /^NOTE:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const update = chatReferencesInput.extend({
  references: z.array(z.string().refine((value) => chatFileReference.test(value) || noteReference.test(value))).max(maxChatFiles),
});

function addReference({ get, updateGrants }: {
  get: (input: { conversationId: string }) => { reference: string }[]; updateGrants: (input: z.output<typeof update>) => unknown;
}) {
  return ({ conversationId, reference }: { conversationId: string; reference: string }) => {
    const references = get({ conversationId }).map((item) => item.reference);
    if (references.includes(reference)) return;
    if (references.length >= maxChatFiles) throw new Error('Remove a chat reference before adding the transcript.');
    updateGrants({ conversationId, references: [...references, reference] });
  };
}

export function createChatReferences({ registry, db, library, notes }: { registry: DesktopRegistry; db: DatabaseSync; library: Library; notes: OfficeNotesReader }) {
  db.exec(`CREATE TABLE IF NOT EXISTS desktop_chat_references (
    conversation_id TEXT NOT NULL REFERENCES ai_chats(id) ON DELETE CASCADE,
    reference TEXT NOT NULL, PRIMARY KEY (conversation_id, reference)
  ) STRICT`);
  const conversation = db.prepare(`SELECT 1 FROM ai_chats WHERE id = ? AND ${liveRecord('chat', 'ai_chats.id')}`);
  const list = db.prepare('SELECT reference FROM desktop_chat_references WHERE conversation_id = ? ORDER BY rowid');
  const clear = db.prepare('DELETE FROM desktop_chat_references WHERE conversation_id = ?');
  const insert = db.prepare('INSERT INTO desktop_chat_references (conversation_id, reference) VALUES (?, ?)');
  const describe = (reference: string): ChatReference | undefined => {
    if (noteReference.test(reference)) {
      try { return { reference, name: notes.get({ id: reference.slice(5) }).title, kind: 'note' as const }; }
      catch { return undefined; }
    }
    const item = library.get({ id: reference.slice(4) });
    return item && { reference, name: item.name, kind: item.kind, mime: item.mime };
  };
  const get = ({ conversationId }: { conversationId: string }) => !conversation.get(conversationId) ? [] : (list.all(conversationId) as { reference: string }[])
    .flatMap(({ reference }) => describe(reference) ?? []);
  const updateGrants = ({ conversationId, references }: z.output<typeof update>) => {
    if (!conversation.get(conversationId)) throw new Error('This conversation is unavailable.');
    const selected = [...new Set(references)].map(describe);
    if (!selected.every((item) => item !== undefined)) throw new Error('A selected reference is no longer available.');
    if (selected.filter(({ kind }) => kind === 'image').length > 6) throw new Error('Choose up to six images.');
    sqliteTransaction({ db, work: () => {
      clear.run(conversationId);
      for (const { reference } of selected) insert.run(conversationId, reference);
    } });
    return selected;
  };
  registry.register(command({ output: jsonOutput, id: 'chat.saveReferences', input: update, risk: 'local-reversible', uiOnly: true,
    description: 'Grant a conversation access to the files and notes selected by the user.',
    humanStep: { reason: 'human-decision', hint: 'Open References for this chat, select the files or notes, and choose Save references.', assistedBy: 'chat.references' },
    apply: updateGrants }));
  registry.register(command({ output: jsonOutput, id: 'chat.references', input: z.strictObject({}), risk: 'read',
    description: 'List the Library and note references the user granted to this conversation.',
    apply: (_, caller) => caller.chatScope?.libraryChatId ? get({ conversationId: caller.chatScope.libraryChatId }) : [] }));
  return {
    get,
    add: addReference({ get, updateGrants: (input) => updateGrants(update.parse(input)) }),
  };
}

export type ChatReferences = ReturnType<typeof createChatReferences>;

export function referenceContext({ references }: { references: ReturnType<ChatReferences['get']> }) {
  const files = references.filter(({ kind }) => kind !== 'note');
  const pdfFileIds = files.filter(({ mime }) => mime === pdfMime).map(({ reference }) => reference.slice(4));
  const documentRefs = references.filter(({ kind }) => kind === 'note').map(({ reference }) => reference);
  return {
    files: files.map(({ reference }) => reference), pdfFileIds, documentRefs,
    prompt: references.length ? '\n\nReferences approved by the user for this conversation:\n' + JSON.stringify(references) : '',
  };
}
