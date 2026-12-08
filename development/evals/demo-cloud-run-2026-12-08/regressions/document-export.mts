import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allowChatPdf } from '../../../../features/documents/src/tools/pdf/access.ts';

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
