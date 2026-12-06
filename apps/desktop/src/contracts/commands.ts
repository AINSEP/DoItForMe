import type { AssistantAction } from './assistant-context.ts';
import type { RendererCommandCall } from '../features/command-gate/contracts/index.ts';
import type { Approval } from '@difm/commands';

export const COMMAND_CHANNELS = {
  state: 'difm:commands:state',
  invoke: 'difm:commands:invoke',
  answer: 'difm:commands:answer',
  changed: 'difm:commands:changed',
  navigate: 'difm:commands:navigate',
} as const;

export type PageHistoryDirection = 'back' | 'forward';
export type PageNavigation = { id: string } & ({ page: string } | { direction: PageHistoryDirection });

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
