import { useMemo } from 'react';
import type { ChatAttachment } from '@jini-ai/chat';
import { chatFileReference, maxChatFiles, maxChatFilesBytes, type ChatFilesBridge } from '../../contracts/chat-files.ts';

function createAttachmentAccess({ bridge, conversationId }: { bridge: ChatFilesBridge; conversationId: string }) {
  return {
    uploadAttachments: async (files: File[], options?: { signal: AbortSignal }) => {
      if (files.length > maxChatFiles || files.reduce((total, { size }) => total + size, 0) > maxChatFilesBytes) {
        throw new Error('Attach up to 12 files and 48 MiB at a time.');
      }
      const input = await Promise.all(files.map(async (file) => ({ name: file.name, bytes: await file.arrayBuffer() })));
      options?.signal.throwIfAborted();
      return bridge.upload({ conversationId, files: input });
    },
    validateAttachments: (attachments: readonly ChatAttachment[]) => bridge.resolve({
      conversationId, references: attachments.map(({ path }) => path).filter((path) => chatFileReference.test(path)),
    }),
  };
}

export function useAttachmentAccess({ bridge, conversationId }: { bridge?: ChatFilesBridge; conversationId?: string }) {
  return useMemo(() => bridge && conversationId ? createAttachmentAccess({ bridge, conversationId }) : {}, [bridge, conversationId]);
}
