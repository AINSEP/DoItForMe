export const setupChannels = {
  read: 'difm:setup:read',
  engines: 'difm:setup:engines',
  complete: 'difm:setup:complete',
} as const;

import type { SetupEngine } from './chat-ports.ts';

export interface SetupBridge {
  read: () => Promise<{ complete: boolean }>;
  engines: () => Promise<SetupEngine[]>;
  complete: () => Promise<void>;
}
