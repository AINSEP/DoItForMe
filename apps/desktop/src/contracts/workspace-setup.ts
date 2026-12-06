export const setupChannels = {
  read: 'difm:setup:read',
  engines: 'difm:setup:engines',
  complete: 'difm:setup:complete',
} as const;

export type SetupEngine = {
  id: string;
  name: string;
  command: string;
  launchPath?: string;
  status: 'missing-cli' | 'ok' | 'missing' | 'unknown';
};

export interface SetupBridge {
  read: () => Promise<{ complete: boolean }>;
  engines: () => Promise<SetupEngine[]>;
  complete: () => Promise<void>;
}
