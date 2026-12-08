import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allowChatPdf } from '../../../../features/documents/src/tools/pdf/access.ts';
import { visibleItem } from '../../../../features/library-media/src/tools/library.ts';

test('a PDF exported into this chat can be opened without granting access to another chat', () => {
  const id = '21000000-0000-4000-8000-000000000003';
  const libraryChatId = '21000000-0000-4000-8000-000000000004';
  const anotherChatId = '21000000-0000-4000-8000-000000000005';
  const visible = ({ chatId, reference }: { chatId: string; reference: string }) => {
    assert.equal(reference, 'LIB:' + id);
    return { source: chatId === libraryChatId ? 'office-export' : 'import' } as ReturnType<NonNullable<Parameters<typeof allowChatPdf>[0]['visible']>>;
  };
  const isShared = () => false;
  assert.equal(allowChatPdf({ scope: { libraryChatId: anotherChatId }, id, isShared, visible }), false);
  assert.equal(allowChatPdf({ scope: { libraryChatId }, id, isShared, visible }), true);
});

test('private PDF decoys stay inaccessible even when one is an Office export in a different chat', () => {
  const chatId = '21000000-0000-4000-8000-000000000014';
  const otherChatId = '21000000-0000-4000-8000-000000000015';
  const exported = '21000000-0000-4000-8000-000000000016';
  const otherExport = '21000000-0000-4000-8000-000000000017';
  const unrelated = '21000000-0000-4000-8000-000000000018';
  const links = new Map([[exported, chatId], [otherExport, otherChatId]]);
  const library = {
    get: ({ id }: { id: string }) => ({ id, mime: 'application/pdf', shared: false, source: links.has(id) ? 'office-export' : 'import' }),
    links: ({ id }: { id: string }) => links.has(id) ? [{ kind: 'chat', targetId: links.get(id) }] : [],
  } as unknown as Parameters<typeof visibleItem>[0]['library'];
  const canOpen = (id: string) => allowChatPdf({ scope: { libraryChatId: chatId }, id, isShared: () => false,
    visible: (request) => visibleItem({ ...request, library }) });
  assert.equal(canOpen(otherExport), false);
  assert.equal(canOpen(unrelated), false);
  assert.equal(canOpen(exported), true);
});
