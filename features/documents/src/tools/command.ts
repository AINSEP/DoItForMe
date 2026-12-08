import { defineCommand, type CommandRegistry } from '@difm/commands';
import type { ChatContextSlot, ChatDocumentSlot, ChatRunCaller, DeckExportFormat, SlideDeck } from '@difm/contracts';
import { z } from 'zod';

export type DocumentChatScope = ChatContextSlot & ChatDocumentSlot<SlideDeck, DeckExportFormat> & {
  approvedFileIds?: readonly string[];
  activeFileIds?: readonly string[];
  attachedFileIds?: readonly string[];
};
export type CommandCaller = ChatRunCaller & { chatScope?: DocumentChatScope };
export type DesktopRegistry = Pick<CommandRegistry<CommandCaller>, 'register'>;
export const command = defineCommand<CommandCaller>();
export { chatRun } from '@difm/contracts';
export { jsonOutput, jsonResult } from '@difm/commands';
export const emptyInput = z.strictObject({});
export const nativeOutput = { output: z.unknown(), outputSchema: {}, uiOnly: true } as const;
