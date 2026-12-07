import { bindAssistantBridge as bindBridge } from './composition/bridges/chat-adapters.ts';
import { priorFailure } from './composition/diagnostics/dispatcher.ts';
import { commandBodyLimit, type CommandActivity } from './command-activity.ts';

export function bindAssistantBridge({ dispatch }: CommandActivity,
  ports: Pick<Parameters<typeof bindBridge>[0], 'run' | 'describe'>) {
  return bindBridge({ ...ports, observe: dispatch, priorFailure, commandBodyLimit });
}
