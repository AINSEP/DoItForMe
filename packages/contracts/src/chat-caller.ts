import type { ChatRunCaller } from './chat-ports.js';

export function chatRun(caller: ChatRunCaller) {
  const tool = caller.tool;
  if (!tool) throw new CommandRefusal('INPUT', 'Run this command from an active desktop chat.');
  const { context } = tool;
  if (context.principal.id !== 'desktop-operator') throw new Error('Command access denied.');
  context.signal.throwIfAborted();
  return { ...tool, runId: context.run.id, signal: context.signal };
}
import { CommandRefusal } from '@difm/commands';
