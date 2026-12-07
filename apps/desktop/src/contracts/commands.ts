import type { PageNavigation } from '@difm/contracts';
export { COMMAND_CHANNELS, type PageHistoryDirection, type PageNavigation } from '@difm/contracts';
import type { AssistantAction } from './assistant-context.ts';
import type { RendererCommandCall } from '../features/command-gate/contracts/index.ts';
import type { Approval } from '@difm/commands';

export type CommandUiState = {
  approvals: Approval[];
  navigation: PageNavigation | null;
  assistant?: { id: string; action: AssistantAction };
};

export interface CommandBridge {
  invoke: (call: RendererCommandCall) => Promise<unknown>;
  state: () => Promise<CommandUiState>;
  answer: (input: { id: string; approved: boolean }) => Promise<void>;
  navigate: (input: { page: string }) => Promise<unknown>;
  onChanged: (input: { listener: () => void }) => () => void;
}
