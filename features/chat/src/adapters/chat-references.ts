import { chatNoteReference as noteReference } from '../tools/chat-inputs.js';
import type { ChatSqliteTransaction } from './sqlite-port.js';
import type { DatabaseSync } from 'node:sqlite';
import type { ChatAttachmentLibraryPort } from '@difm/contracts';
import type { OfficeNotesReader } from '@difm/contracts';
import { z } from 'zod';
import { chatFileReference, maxChatFiles, type ChatReference, type ChatFailureReporter } from '@difm/contracts';

import { chatReferenceGrant } from '../tools/chat-inputs.js';
function addReference({ get, updateGrants }: {
  get: (input: { conversationId: string }) => { reference: string }[]; updateGrants: (input: z.output<typeof chatReferenceGrant>) => unknown;
}) {
  return ({ conversationId, reference }: { conversationId: string; reference: string }) => {
    const references = get({ conversationId }).map((item) => item.reference);
    if (references.includes(reference)) return;
    if (references.length >= maxChatFiles) throw new Error('Remove a chat reference before adding the transcript.');
    updateGrants({ conversationId, references: [...references, reference] });
  };
}

export function createChatReferences({ db, library, notes, liveChat, sqliteTransaction, report }: {
  db: DatabaseSync; library: Pick<ChatAttachmentLibraryPort, 'get'>; notes: OfficeNotesReader;
  liveChat: string; sqliteTransaction: ChatSqliteTransaction; report?: ChatFailureReporter;
}) {
  db.exec(`CREATE TABLE IF NOT EXISTS desktop_chat_references (
    conversation_id TEXT NOT NULL REFERENCES ai_chats(id) ON DELETE CASCADE,
    reference TEXT NOT NULL, PRIMARY KEY (conversation_id, reference)
  ) STRICT`);
  const conversation = db.prepare(`SELECT 1 FROM ai_chats WHERE id = ? AND ${liveChat}`);
  const list = db.prepare('SELECT reference FROM desktop_chat_references WHERE conversation_id = ? ORDER BY rowid');
  const clear = db.prepare('DELETE FROM desktop_chat_references WHERE conversation_id = ?');
  const insert = db.prepare('INSERT INTO desktop_chat_references (conversation_id, reference) VALUES (?, ?)');
  const describe = (reference: string): ChatReference | undefined => {
    if (noteReference.test(reference)) {
      try { return { reference, name: notes.get({ id: reference.slice(5) }).title, kind: 'note' as const }; }
      catch (error) {
        if (!(error instanceof Error) || error.message !== 'This note is unavailable.') report?.({ operation: 'chat.references.note', error });
        return undefined;
      }
    }
    const item = library.get({ id: reference.slice(4) });
    return item && { reference, name: item.name, kind: item.kind, mime: item.mime };
  };
  const get = ({ conversationId }: { conversationId: string }) => !conversation.get(conversationId) ? [] : (list.all(conversationId) as { reference: string }[])
    .flatMap(({ reference }) => describe(reference) ?? []);
  const updateGrants = ({ conversationId, references }: z.output<typeof chatReferenceGrant>) => {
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
  return {
    get, describe, updateGrants,
    add: addReference({ get, updateGrants: (input) => updateGrants(chatReferenceGrant.parse(input)) }),
  };
}

export type ChatReferences = ReturnType<typeof createChatReferences>;

export function referenceContext({ references }: { references: ReturnType<ChatReferences['get']> }) {
  const files = references.filter(({ kind }) => kind !== 'note');
  const pdfFileIds = files.filter(({ mime }) => mime === 'application/pdf').map(({ reference }) => reference.slice(4));
  const documentRefs = references.filter(({ kind }) => kind === 'note').map(({ reference }) => reference);
  return {
    files: files.map(({ reference }) => reference), pdfFileIds, documentRefs,
    prompt: references.length ? '\n\nReferences approved by the user for this conversation:\n' + JSON.stringify(references) : '',
  };
}
