import { approvalLifetimeMs, type ActionChoice, type ActionMode, type ActionRoute } from '@difm/contracts';
import { actionTarget, type ActionModeStore } from './store.ts';
import type { CommandCaller } from '../../tools/commands.ts';

type Resources = {
  plugin: (candidate: NonNullable<ActionRoute['plugin']>) => boolean;
  shared: () => string | undefined;
  sharedAvailable: () => boolean;
  computer: (target?: string) => string | undefined;
};

const modeNames = {
  plugin: 'Plugin and app tools',
  'browser-tab': 'Browser tab',
  computer: 'Computer control',
};
type Target = { mode: ActionMode; target: string };

type ConsentPorts = { store: ActionModeStore;
  ownerAvailable(): boolean; askOwner(input: { title: string; target: string; signal: AbortSignal; runId?: string }): Promise<boolean>; changed: () => void };

function isBackground(caller: CommandCaller) {
  const scope = caller.chatScope;
  return scope?.scheduled || scope?.phone || scope?.channelMessage;
}

function ownerSignal({ ownerAvailable }: ConsentPorts, { mode, target, caller }: Target & { caller: CommandCaller }) {
  const lifetime = caller.signal ?? caller.tool?.context.signal;
  if (!ownerAvailable() || !lifetime || isBackground(caller)) {
    throw new Error(`Allow ${target} in Settings → How the AI can act before using ${modeNames[mode]}.`);
  }
  return AbortSignal.any([lifetime, AbortSignal.timeout(approvalLifetimeMs)]);
}

function reviewTarget(ports: ConsentPorts, { mode, target, caller }: Target & { caller: CommandCaller }) {
  const ask = caller.chatScope?.approveInChat;
  if (!ask) {
    if (caller.chatScope?.libraryChatId) throw new Error('The action mode approval is unavailable.');
    const signal = ownerSignal(ports, { mode, target, caller });
    const run = caller.actor === 'agent' ? { runId: caller.turn } : {};
    return { signal, confirm: () => ports.askOwner({ title: modeNames[mode], target, signal, ...run }) };
  }
  const signal = caller.signal ?? caller.tool?.context.signal;
  if (!signal) throw new Error('The action mode permission is unavailable.');
  return { signal, confirm: () => ask({
    signal,
    descriptor: { id: 'action.permission', metadata: { title: 'Allow this action mode?',
      summary: 'Allow the AI to use this action mode for this target.', actionVerb: 'Allow' } },
    details: [{ label: 'Action mode', value: modeNames[mode], translateValue: true }, { label: 'Target', value: target }],
  }) };
}

function createConsent(ports: ConsentPorts) {
  const { store, changed } = ports;
  const pending = new Set<string>();
  return async ({ mode, target, caller }: Target & { caller: CommandCaller }) => {
    if (store.permission(mode, target)) return;
    const { signal, confirm } = reviewTarget(ports, { mode, target, caller });
    const key = JSON.stringify([mode, target]);
    if (pending.has(key)) throw new Error('A permission request for this target is already open.');
    signal.throwIfAborted();
    const report = caller.tool?.options?.onApprovalStateChange ?? (() => {});
    pending.add(key);
    let decision: 'approved' | 'declined' | 'abandoned' = 'abandoned';
    try {
      report({ pending: true });
      const accepted = await confirm() && !signal.aborted && store.enabled(mode);
      decision = accepted ? 'approved' : 'declined';
      if (!accepted) throw new Error('The action mode permission was declined.');
      store.permit(mode, target, true);
      changed();
    } finally {
      pending.delete(key);
      report({ pending: false, decision });
    }
  };
}

function chooseOtherMode({ input, siteMode, computer }: {
  input: ActionRoute; siteMode: (site: string) => ActionChoice | undefined; computer: (app?: string) => ActionChoice | null;
}) {
  if (input.site) return siteMode(actionTarget('browser-tab', input.site)) ?? null;
  const desktop = input.app || input.computer ? computer(input.app) : null;
  return desktop;
}

function resultOutcome(result: unknown): ActionAuditOutcome {
  if (!result || typeof result !== 'object' || !('status' in result)) return 'completed';
  if (result.status === 'declined') return 'declined';
  if (result.status === 'human_action_required') return 'stopped';
  return ['unavailable', 'failed', 'invalid_value'].includes(String(result.status)) ? 'failed' : 'completed';
}

export function bindActionRouter({ store, resources, changed, ...ports }: Parameters<typeof createConsent>[0] & { resources: Resources }) {
  const consent = createConsent({ store, changed, ...ports });
  const choice = (mode: ActionMode, target: string, active: boolean): ActionChoice => ({
    mode, target, active, permission: store.permission(mode, target) ? 'allowed' : 'ask',
  });
  const siteMode = (target: string) => {
    if (store.enabled('browser-tab') && resources.sharedAvailable()) return choice('browser-tab', target, resources.shared() === target);
  };
  function computerMode(app?: string) {
    if (!store.enabled('computer')) return null;
    const granted = resources.computer(app);
    if (granted) return choice('computer', granted, true);
    return app ? choice('computer', actionTarget('computer', app), false) : null;
  }
  function route(input: ActionRoute): ActionChoice | null {
    const { plugin } = input;
    if (plugin && store.enabled('plugin') && resources.plugin(plugin)) return choice('plugin', plugin.id, true);
    return chooseOtherMode({ input, siteMode, computer: computerMode });
  }
  return {
    route,
    async perform<T>(action: Target & { operation: string; caller: CommandCaller; existingGrant?: boolean }, execute: () => Promise<T>) {
      const { mode, target, operation, caller, existingGrant } = action;
      const runId = caller.turn;
      let outcome: ActionAuditOutcome = 'declined';
      try {
        if (!store.enabled(mode)) throw new Error(`${modeNames[mode]} is disabled in Settings.`);
        if (!existingGrant) await consent(action);
        caller.signal?.throwIfAborted();
        outcome = 'failed';
        const result = await execute();
        outcome = resultOutcome(result);
        return result;
      } finally {
        store.record({ runId, mode, target, operation, outcome: caller.signal?.aborted ? 'stopped' : outcome });
        changed();
      }
    },
  };
}

type ActionAuditOutcome = 'completed' | 'stopped' | 'failed' | 'declined';
export type ActionRouter = ReturnType<typeof bindActionRouter>;
