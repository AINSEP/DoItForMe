import { useFormats, type Translate } from '../i18n/index.ts';
import { useMemo } from 'react';
import type { ChatAttachment } from '@jini-ai/chat';
import { chatFileReference, maxChatFiles, maxChatFilesBytes, type ChatFilesBridge } from '../../contracts/chat-files.ts';

function createAttachmentAccess({ bridge, conversationId, t, locale }: { bridge: ChatFilesBridge; conversationId: string; t: Translate; locale: string }) {
  return {
    uploadAttachments: async (files: File[], options?: { signal: AbortSignal }) => {
      if (files.length > maxChatFiles || files.reduce((total, { size }) => total + size, 0) > maxChatFilesBytes) {
        throw new Error(t('Attach up to {files} files and {size} at a time.', {
          files: maxChatFiles.toLocaleString(locale), size: (maxChatFilesBytes / 2 ** 20).toLocaleString(locale) + ' MiB',
        }));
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
  const { t, locale } = useFormats();
  return useMemo(() => bridge && conversationId ? createAttachmentAccess({ bridge, conversationId, t, locale }) : {},
    [bridge, conversationId, t, locale]);
}
