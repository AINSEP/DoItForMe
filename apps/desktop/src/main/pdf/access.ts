import { workspaceFileGrants } from '../workspace-files.ts';
import type { Library } from '@difm/library-media';
import type { DesktopRunScope } from '../desktop-agent-turn-policy.ts';
import { visibleItem } from '@difm/library-media/tools';

/**
 * Which PDFs an assistant turn may use. A PDF the user shared with the assistant (the PDFs page share switch) is
 * available in any chat turn, the same rule Library tools follow. Otherwise the PDF must be approved for the
 * conversation, attached to it, or a draft the assistant made in it.
 */
export function allowChatPdf({ scope, id, isShared, library }: {
  scope: DesktopRunScope | null | undefined; id: string; isShared: (input: { id: string }) => boolean; library?: Library;
}) {
  if (!scope) return false;
  if (isShared({ id })) return true;
  if (workspaceFileGrants(scope)?.includes(id)) return true;
  return allowLinkedPdf({ scope, id, library });
}

function allowLinkedPdf({ scope, id, library }: { scope: DesktopRunScope; id: string; library?: Library }) {
  const chatId = scope.libraryChatId;
  if (!chatId || !library) return false;
  try {
    const item = visibleItem({ library, chatId, reference: `LIB:${id}` });
    return Boolean(item.source === 'pdf-draft' || scope.attachedFileIds?.includes(id));
  } catch { return false; }
}
