import { defineCommand, type CommandRegistry } from '@difm/commands';
import type { ChatRunCaller } from '@difm/contracts';
import type { ExtensionChatScope } from '../core/ports.ts';

export { chatRun } from '@difm/contracts';
export { jsonOutput } from '@difm/commands';
export type CommandCaller = ChatRunCaller & { skill?: string; chatScope?: ExtensionChatScope };
export type DesktopRegistry = Pick<CommandRegistry<CommandCaller>, 'register'>;
export const command = defineCommand<CommandCaller>();

import { z } from 'zod';
export const emptyInput = z.strictObject({});
export const nativeOutput = { output: z.unknown(), outputSchema: {}, uiOnly: true } as const;
