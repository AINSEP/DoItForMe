import { defineCommand, type Command } from '@difm/commands';
import type { ChatRunCaller, ChatContextSlot } from '@difm/contracts';
import { z } from 'zod';

export type ChatCommandCaller = ChatRunCaller & { chatScope?: ChatContextSlot };
export type ChatCommandRegistrar = { register: (command: Command<ChatCommandCaller>) => void };
export const command = defineCommand<ChatCommandCaller>();
export { jsonOutput } from '@difm/commands';
export const emptyInput = z.strictObject({});
// Local renderer actions may carry binary data or select a platform file.
export const nativeOutput = { output: z.unknown(), outputSchema: {}, uiOnly: true } as const;
