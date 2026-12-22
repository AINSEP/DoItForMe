import type { ChatAttachmentLibraryPort, LibraryItem } from '@difm/contracts';
import { fastApiId } from '@difm/contracts';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ChatAttachment } from '@jini-ai/chat';
import type { ApprovedAttachments } from '@jini-ai/daemon/host';
import { type ChatFilesBridge, chatAttachmentSource, chatFileReference } from '@difm/contracts';
import { libraryReference } from '@difm/contracts';
import type { ChatDatabasePorts } from './chat-database.ts';

function chatAttachment({ item, order }: { item: LibraryItem; order: number }): ChatAttachment {
  return { path: libraryReference(item), name: item.name, kind: item.kind === 'image' ? 'image' : 'file', size: item.size, order };
}

type ChatFilePorts = { library: ChatAttachmentLibraryPort; conversations: ChatDatabasePorts['conversations']; userData: string };

function chatItem({ library, reference, conversationId }: { library: ChatAttachmentLibraryPort; reference: string; conversationId: string }) {
  if (!chatFileReference.test(reference)) return;
  const item = library.get({ id: reference.slice(4) });
  if (item?.source !== chatAttachmentSource) return;
  if (library.links(item).some(({ kind, targetId }) => kind === 'chat' && targetId === conversationId)) return item;
}

function bindChatFiles({ library, conversations }: ChatFilePorts): Pick<ChatFilesBridge, 'upload' | 'resolve'> {
  return {
    upload: async ({ conversationId, files: input }) => {
      await conversations.loadMessages({ conversationId });
      const items = await library.saveChatBatch({ conversationId, files: input });
      return items.map((item, order) => chatAttachment({ item, order }));
    },
    resolve: async ({ references, conversationId }) => {
      return references.flatMap((reference, order) => {
        const item = chatItem({ library, reference, conversationId });
        return item ? [chatAttachment({ item, order })] : [];
      });
    },
  };
}

const noImages = { attachments: {}, dispose: async () => {} };

function describeAttachments({ items }: { items: LibraryItem[] }) {
  return items.map((item) => ({ reference: libraryReference(item), name: item.name, mime: item.mime }));
}

export const supportsChatImages = ({ agentId }: { agentId: string }) => ['claude', 'codex', fastApiId].includes(agentId);

function bindImages({ library, userData }: Pick<ChatFilePorts, 'library' | 'userData'>) {
  return async ({ items, agentId }: { items: LibraryItem[]; agentId: string }): Promise<{
    attachments: ApprovedAttachments; dispose: () => Promise<void>;
  }> => {
    if (!supportsChatImages({ agentId })) return noImages;
    const pixels: Uint8Array[] = [];
    for (const item of items.filter(({ kind }) => kind === 'image').slice(0, 6)) {
      const data = await library.readChatImage(item);
      if (!data) throw new Error(`Could not decode “${item.name}” as an image.`);
      pixels.push(data);
    }
    if (!pixels.length) return noImages;
    return prepareImageAttachments({ pixels, agentId, userData });
  };
}

export const chatImagesPrefix = 'chat-images-';

export async function prepareImageAttachments({ pixels, agentId, userData }: {
  pixels: Uint8Array[]; agentId: string; userData: string;
}): Promise<{ attachments: ApprovedAttachments; dispose: () => Promise<void> }> {
  if (!supportsChatImages({ agentId })) throw new Error('The selected engine does not support image attachments.');
  if (agentId !== 'codex') return {
    ...noImages, attachments: { imageContents: pixels.map((data) => ({ mimeType: 'image/jpeg', data: Buffer.from(data).toString('base64') })) },
  };
  const directory = await mkdtemp(path.join(userData, chatImagesPrefix));
  const dispose = () => rm(directory, { recursive: true, force: true });
  try {
    const imagePaths = await Promise.all(pixels.map(async (data, index) => {
      const filename = path.join(directory, `${index}.jpg`);
      await writeFile(filename, data, { mode: 0o600 });
      return filename;
    }));
    return { attachments: { imagePaths, uploadRoot: directory }, dispose };
  } catch (error) {
    await dispose();
    throw error;
  }
}

export function createChatFiles(ports: ChatFilePorts) {
  const bridge = bindChatFiles(ports);
  const images = bindImages(ports);
  return {
    ...bridge,
    prepare: async ({ conversationId, references, approved = [], agentId }: { conversationId: string; references: readonly string[]; approved?: readonly string[]; agentId: string }) => {
      const items = references.map((reference) => chatItem({ ...ports, reference, conversationId }));
      if (!items.every((item) => item !== undefined)) throw new Error('One or more chat attachments are no longer available.');
      const attachments = items.map((item, order) => chatAttachment({ item, order }));
      const uploads = new Set(references);
      const granted = approved.filter((reference) => !uploads.has(reference))
        .flatMap((reference) => ports.library.get({ id: reference.slice(4) }) ?? []);
      const available = [...items, ...granted];
      if (available.filter(({ kind }) => kind === 'image').length > 6) throw new Error('Use up to six images across chat references and attachments.');
      return { files: attachments, details: describeAttachments({ items }), ...await images({ items: available, agentId }) };
    },
  };
}

export type ChatFiles = ReturnType<typeof createChatFiles>;
