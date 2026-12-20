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
    id: 'settings.local_access.get', description: 'Check whether local HTTP API and MCP access is currently open or locked.\nUse when: diagnosing local MCP 401/403 authentication errors or verifying the current local API security mode.\nDon\'t use when: changing local access between open and locked — use settings.local_access.set instead; reading display or appearance preferences — use settings.get instead.\nArguments: none; pass an empty object {}.\nReturns: object with localAccess ("open" or "locked"); mcpToken is included only for user-initiated renderer calls when locked, never returned to agents.\nSide effects: none (read-only); does NOT change local access settings or reveal tokens to agents.\nFails when: unexpected arguments are passed (INPUT).\nKeywords: local api access, mcp lock status, local token mode. Example requests: "Is local API access locked right now?"; "Check why local MCP returned 401".',
    risk: 'read', input: z.strictObject({}), example: {}, output: status,
    apply: (_, caller) => read(caller.actor),
  }));
  registry.register(command({
    id: 'settings.local_access.set', description: 'Switch local HTTP API and MCP access between locked (token required) and open (any local program).\nUse when: the user asks to lock down local API/MCP access immediately or allow local programs without a token.\nDon\'t use when: only checking the current access mode — use settings.local_access.get instead; changing display settings — use settings.set instead.\nArguments: localAccess (required: "locked" to require credentials immediately, or "open" to allow all local programs).\nReturns: object with localAccess ("open" or "locked") and optional mcpToken (only for user renderer calls when locked).\nSide effects: persists localAccess and localAccessLock in app values, updates the running local HTTP host mode, and emits an app-data change event; setting "open" is external risk and requires non-batchable owner approval.\nFails when: localAccess is missing or not "open" or "locked" (INPUT), approval to unlock is declined/cancelled (CommandApprovalError), state changed during review (CHANGED), or an undo is running (BUSY).\nKeywords: lock local api, unlock mcp access, local security setting. Example requests: "Lock local API access so programs need a token"; "Allow local tools to connect without a token".',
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
