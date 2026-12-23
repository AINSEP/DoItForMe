import { pdfDraftSource, pdfSignedSource } from '@jini-ai/office/pdf/signing';
import type { CommandCaller, DocumentChatScope } from '../command.js';
import type { VisibleDocument } from '../../core/library-ports.js';
import { CommandRefusal } from '@difm/commands';
import { ToolInputError } from '@jini-ai/core';

export function workspaceFileGrants(scope?: DocumentChatScope | null) {
  if (!scope) return;
  return [...(scope.approvedFileIds ?? []), ...(scope.activeFileIds ?? [])];
}

/**
 * Which PDFs an assistant turn may use. A PDF the user shared with the assistant (the PDFs page share switch) is
 * available in any chat turn, the same rule Library tools follow. Otherwise the PDF must be approved for the
 * conversation, attached to it, or a draft the assistant made in it.
 */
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
    // Office exports are also chat-created documents. Library visibility checks the link for this chat.
    return item.source === pdfDraftSource || item.source === pdfSignedSource || item.source === 'office-export' || Boolean(scope.attachedFileIds?.includes(id));
  } catch (error) {
    if (error instanceof ToolInputError) return false;
    throw error;
  }
}

/** The PDF tools run only for the desktop owner's chat run. `localUser` lets the person's own screen call through. */
export function requireChatRun(caller: CommandCaller, { localUser }: { localUser: boolean }) {
  if (localUser && caller.actor === 'user') return;
  const context = caller.tool?.context;
  if (!context) throw new CommandRefusal('INPUT', 'This command requires a chat run.');
  if (context.principal.id !== 'desktop-operator') throw new CommandRefusal('UNAVAILABLE');
  context.signal.throwIfAborted();
}
