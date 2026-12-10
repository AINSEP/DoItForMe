import type { BrowserAccess } from '@difm/contracts';
import type { PageNavigation, RouteTranslation } from '@difm/contracts';
export { COMMAND_CHANNELS, type PageHistoryDirection, type PageNavigation } from '@difm/contracts';
import type { AssistantAction } from './assistant-context.ts';
import type { RendererCommandCall } from '@difm/contracts/renderer-command';
import type { Approval } from '@difm/commands';

export type CommandUiState = {
  approvals: Approval[];
  navigation: PageNavigation | null;
  download?: { id: string; path: string };
  assistant?: { id: string; action: AssistantAction };
};

export interface CommandBridge {
  invoke: (call: RendererCommandCall) => Promise<unknown>;
  state: () => Promise<CommandUiState>;
  answer: (input: { id: string; approved: boolean; browserAccess?: BrowserAccess }) => Promise<void>;
  navigate: (input: { page: string }) => Promise<unknown>;
  resolveRouteAddress?: (hash: string) => Promise<RouteTranslation>;
  onChanged: (input: { listener: () => void }) => () => void;
}
