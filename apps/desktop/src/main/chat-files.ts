import { fastApiId } from '../contracts/fast-api.ts';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Library, LibraryItem } from '@difm/library';
import { createImageThumbnail } from '@difm/library/node';
import type { ChatAttachment } from '@jini-ai/chat';
import type { ApprovedAttachments } from '@jini-ai/daemon/host';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { type ChatFilesBridge, chatAttachmentSource, chatFileChannels, chatFileReference, maxChatFiles, maxChatFilesBytes } from '../contracts/chat-files.ts';
import { libraryReference } from '../contracts/library.ts';
import type { ChatDatabasePorts } from './chat-database.ts';
import type { LibraryFileStore } from './library/files.ts';

const id = z.string().regex(/^[\w-]{1,80}$/u);
const reference = z.string().regex(chatFileReference);
const upload = z.strictObject({ conversationId: id, files: z.array(z.strictObject({
  name: z.string().trim().min(1).max(240), bytes: z.instanceof(ArrayBuffer),
})).min(1).max(maxChatFiles).refine((files) => files.reduce((total, { bytes }) => total + bytes.byteLength, 0) <= maxChatFilesBytes) });
const resolve = z.strictObject({ conversationId: id, references: z.array(reference).max(maxChatFiles) });

function chatAttachment({ item, order }: { item: LibraryItem; order: number }): ChatAttachment {
  return { path: libraryReference(item), name: item.name, kind: item.kind === 'image' ? 'image' : 'file', size: item.size, order };
}

type ChatFilePorts = { library: Library; files: LibraryFileStore; conversations: ChatDatabasePorts['conversations']; userData: string };

function chatItem({ library, reference, conversationId }: { library: Library; reference: string; conversationId: string }) {
  if (!chatFileReference.test(reference)) return;
  const item = library.get({ id: reference.slice(4) });
  if (item?.source !== chatAttachmentSource) return;
  if (library.links(item).some(({ kind, targetId }) => kind === 'chat' && targetId === conversationId)) return item;
}

function bindChatFiles({ library, files, conversations }: ChatFilePorts): Pick<ChatFilesBridge, 'upload' | 'resolve'> {
  return {
    upload: async (raw) => {
      const { conversationId, files: input } = upload.parse(raw);
      await conversations.loadMessages({ conversationId });
      const link = { kind: 'chat' as const, targetId: conversationId };
      const items = await library.saveBatch({ inputs: input.map(({ name, bytes }) => ({
        name, source: chatAttachmentSource, link, stage: ({ name }) => files.stageBytes({ name, bytes: new Uint8Array(bytes), limit: maxChatFilesBytes }),
      })) });
      return items.map((item, order) => chatAttachment({ item, order }));
    },
    resolve: async (raw) => {
      const { references, conversationId } = resolve.parse(raw);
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

function bindImages({ files, userData, image }: Pick<ChatFilePorts, 'files' | 'userData'> & {
  image: ReturnType<typeof createImageThumbnail>;
}) {
  return async ({ items, agentId }: { items: LibraryItem[]; agentId: string }): Promise<{
    attachments: ApprovedAttachments; dispose: () => Promise<void>;
  }> => {
    if (!supportsChatImages({ agentId })) return noImages;
    const pixels: Uint8Array[] = [];
    for (const item of items.filter(({ kind }) => kind === 'image').slice(0, 6)) {
      const data = await image({ filePath: files.blobPath(item), mime: item.mime });
      if (!data) throw new Error(`Could not decode “${item.name}” as an image.`);
      pixels.push(data);
    }
    if (!pixels.length) return noImages;
    return prepareImageAttachments({ pixels, agentId, userData });
  };
}

export async function prepareImageAttachments({ pixels, agentId, userData }: {
  pixels: Uint8Array[]; agentId: string; userData: string;
}): Promise<{ attachments: ApprovedAttachments; dispose: () => Promise<void> }> {
  if (!supportsChatImages({ agentId })) throw new Error('The selected engine does not support image attachments.');
  if (agentId !== 'codex') return {
    ...noImages, attachments: { imageContents: pixels.map((data) => ({ mimeType: 'image/jpeg', data: Buffer.from(data).toString('base64') })) },
  };
  const directory = await mkdtemp(path.join(userData, 'chat-images-'));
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
  const images = bindImages({ ...ports, image: createImageThumbnail({ width: 1800, height: 1800, quality: 86 }) });
  return {
    register: ({ ipcMain, assertSender }: { ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void }) => {
      ipcMain.handle(chatFileChannels.upload, (event, input) => { assertSender({ event }); return bridge.upload(input); });
      ipcMain.handle(chatFileChannels.resolve, (event, input) => { assertSender({ event }); return bridge.resolve(input); });
    },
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
