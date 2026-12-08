import { createAgentSelectionStore as create } from './chat-adapters.ts';
import { readLegacySetting, type AppValues } from '../../app-values.ts';
export { readAgentSelection } from './chat-adapters.ts';
export const createAgentSelectionStore = (input: Omit<Parameters<typeof create>[0], 'readLegacy'> & { userData: string; values: AppValues }) =>
  create({ ...input, readLegacy: (key) => readLegacySetting({ ...input, key }) });
