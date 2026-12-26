import type { AskChatApproval } from './run-ports.js';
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

export type InteractiveApprovalCaller = ChatRunCaller & { chatScope?: {
  approveInChat?: AskChatApproval; scheduled?: boolean; channelMessage?: boolean; phone?: unknown;
} };

export function requireInteractiveApproval(caller: InteractiveApprovalCaller) {
  const scope = caller.chatScope;
  if (!scope?.approveInChat || scope.scheduled || scope.channelMessage || scope.phone) {
    throw new CommandRefusal('HUMAN_REQUIRED', 'Open an interactive app chat to request this approval.');
  }
  return chatRun(caller);
}
