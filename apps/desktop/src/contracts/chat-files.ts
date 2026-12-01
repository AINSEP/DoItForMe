import type { ChatAttachment } from '@jini-ai/chat';

export const maxChatFiles = 12;
export const maxChatFilesBytes = 48 * 1024 * 1024;
export const chatAttachmentSource = 'chat-attachment';
export const chatFileChannels = {
  upload: 'difm:chat:upload-files',
  resolve: 'difm:chat:resolve-files',
  references: 'difm:chat:references',
  saveReferences: 'difm:chat:save-references',
  openPublicLink: 'difm:chat:open-public-link',
} as const;

export type ChatFile = { name: string; bytes: ArrayBuffer };

export type ChatReference = { reference: string; name: string; kind: string; mime?: string };

export interface ChatFilesBridge {
  references(input: { conversationId: string }): Promise<ChatReference[]>;
  saveReferences(input: { conversationId: string; references: string[] }): Promise<ChatReference[]>;
  upload(input: { conversationId: string; files: ChatFile[] }): Promise<ChatAttachment[]>;
  resolve(input: { conversationId: string; references: string[] }): Promise<ChatAttachment[]>;
}

export const chatFileReference = /^LIB:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
