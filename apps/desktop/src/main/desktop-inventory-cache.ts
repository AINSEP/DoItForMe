import { startDesktopInventory as create } from './composition/bridges/chat-adapters.ts';
import { readLegacySetting, type AppValues } from './app-values.ts';

export const startDesktopInventory = (input: Omit<Parameters<typeof create>[0], 'readLegacy'> & { userData: string; values: AppValues }) =>
  create({ ...input, readLegacy: (key) => readLegacySetting({ ...input, key }) });
