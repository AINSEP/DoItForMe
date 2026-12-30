import type { ScopedCommandContext } from '@difm/contracts';
import type { SurfaceSnapshot } from '../contracts/chat-ui-events.ts';
import type { AutoPluginTurn } from './composition/bridges/extensions-adapters.ts';

export type DesktopRunScope = ScopedCommandContext & {
  resumeSessionId?: string;
  /** The model the turn was started with. Tool access for OpenCode depends on it. */
  model?: string;
  skillGroupFromComposer?: boolean; typedByPerson?: boolean;
  reportProgress?: (message: string) => void;
  pdfFileIds?: readonly string[];
  surfaces?: readonly SurfaceSnapshot[];
  agentPlugins?: AutoPluginTurn;
};
