import { defineCommand } from '@difm/commands';
import type { ChatRunCaller } from '@difm/contracts';
export { jsonOutput } from '@difm/commands';
export { chatRun } from '@difm/contracts';
export const command = defineCommand<ChatRunCaller>();
