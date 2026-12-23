import type { ScopedCommandContext } from '@difm/contracts';
import type { SurfaceSnapshot } from '../contracts/chat-ui-events.ts';
import type { AutoPluginTurn } from './composition/bridges/extensions-adapters.ts';

export type DesktopRunScope = ScopedCommandContext & {
  resumeSessionId?: string;
  skillGroupFromComposer?: boolean;
  reportProgress?: (message: string) => void;
  pdfFileIds?: readonly string[];
  surfaces?: readonly SurfaceSnapshot[];
  agentPlugins?: AutoPluginTurn;
};
