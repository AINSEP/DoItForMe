import type { DocumentChatScope } from '../command.js';
import type { VisibleDocument } from '../../core/library-ports.js';
import { ToolInputError } from '@jini-ai/core';

export function workspaceFileGrants(scope?: DocumentChatScope | null) {
  if (!scope) return;
  return [...(scope.approvedFileIds ?? []), ...(scope.activeFileIds ?? [])];
}

/** Open/approved PDFs and this conversation's attachments and drafts supplement shared PDFs. */
export function allowChatPdf({ scope, id, isShared, visible }: {
  scope: DocumentChatScope | null | undefined; id: string; isShared: (input: { id: string }) => boolean; visible?: VisibleDocument;
}) {
  if (!scope) return false;
  if (isShared({ id }) || workspaceFileGrants(scope)?.includes(id)) return true;
  return allowLinkedPdf(scope, id, visible);
}

function allowLinkedPdf(scope: DocumentChatScope, id: string, visible?: VisibleDocument) {
  const chatId = scope.libraryChatId;
  if (!chatId || !visible) return false;
  try {
    const item = visible({ chatId, reference: `LIB:${id}` });
    return item.source === 'pdf-draft' || Boolean(scope.attachedFileIds?.includes(id));
  } catch (error) {
    if (error instanceof ToolInputError) return false;
    throw error;
  }
}
