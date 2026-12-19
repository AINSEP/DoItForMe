import { revisionBinding } from '@difm/commands';
import { z } from 'zod';
import type { AppValues } from './app-values.ts';
import { command, type DesktopRegistry } from './commands/service.ts';

const setting = z.strictObject({ localAccess: z.enum(['open', 'locked']) });
const status = setting.extend({ mcpToken: z.string().optional() });
export type LocalAccessMode = z.infer<typeof setting>['localAccess'];

export interface LocalAccessHost {
  update: (mode: LocalAccessMode) => void;
  mcpToken: string;
}

export function registerLocalAccess({ registry, values, changed, host }: {
  registry: DesktopRegistry; values: AppValues; changed: () => void; host: LocalAccessHost | undefined;
}) {
  // Only a confirmed write clears the latch. Editing or deleting the preference alone
  // cannot unlock on restart. Never re-read a weaker preference during this launch.
  let localAccess: LocalAccessMode = values.read({ key: 'localAccess' }) === 'locked'
    || values.read({ key: 'localAccessLock' }) === true ? 'locked' : 'open';
  const save = (mode: LocalAccessMode) => {
    values.setAll({ entries: [['localAccess', mode], ['localAccessLock', mode === 'locked']] });
    localAccess = mode;
    host?.update(mode);
  };
  save(localAccess);
  const read = (actor: string) => localAccess === 'locked' && host && actor === 'user'
    ? { localAccess, mcpToken: host.mcpToken } : { localAccess };
  registry.register(command({
    id: 'settings.local_access.get', description: 'Check whether local API and MCP access is open or locked.',
    risk: 'read', input: z.strictObject({}), example: {}, output: status,
    apply: (_, caller) => read(caller.actor),
  }));
  registry.register(command({
    id: 'settings.local_access.set', description: 'Lock local access or allow all local programs to use the API.',
    approvalBinding: revisionBinding('1', 'settings.local_access.set', setting, () => localAccess),
    risk: 'local-reversible', input: setting, example: { localAccess: 'locked' }, output: status,
    riskFor: ({ localAccess: mode }) => mode === 'open' ? 'external' : 'local-reversible',
    approval: () => ({ title: 'Unlock local access?', detail: 'Any local program can call the API without a token.', confirmLabel: 'Unlock' }),
    apply: (input, caller) => {
      save(input.localAccess);
      changed();
      return read(caller.actor);
    },
  }));
}
