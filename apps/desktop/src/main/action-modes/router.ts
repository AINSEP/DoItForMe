import type { BrowserWindow, Dialog } from 'electron';
import type { ActionChoice, ActionMode, ActionRoute } from '../../contracts/action-modes.ts';
import { actionTarget, type ActionModeStore } from './store.ts';
import type { CommandCaller } from '../commands/service.ts';

type Resources = {
  plugin: (candidate: NonNullable<ActionRoute['plugin']>) => boolean;
  shared: () => string | undefined;
  sharedAvailable: () => boolean;
  isolated: () => boolean;
  computer: (target?: string) => string | undefined;
};

const modeNames = {
  plugin: 'Plugin and app tools',
  'browser-tab': 'Browser tab',
  'isolated-browser': 'Isolated browser',
  computer: 'Computer control',
};
type Target = { mode: ActionMode; target: string };

type ConsentPorts = { store: ActionModeStore; dialog: Pick<Dialog, 'showMessageBox'>;
  window: () => BrowserWindow | undefined; focus: () => void; changed: () => void };

function isBackground(caller: CommandCaller) {
  const scope = caller.chatScope;
  return scope?.scheduled || scope?.phone || scope?.channelMessage;
}

function ownerWindow({ window }: ConsentPorts, { mode, target, caller }: Target & { caller: CommandCaller }) {
  const parent = window();
  const lifetime = caller.signal ?? caller.tool?.context.signal;
  if (!parent || parent.isDestroyed() || !lifetime || isBackground(caller)) {
    throw new Error(`Allow ${target} in Settings → How the AI can act before using ${modeNames[mode]}.`);
  }
  return { parent, signal: AbortSignal.any([lifetime, AbortSignal.timeout(90_000)]) };
}

async function askOwner({ dialog, focus }: ConsentPorts, { mode, target, parent, signal }: Target & ReturnType<typeof ownerWindow>) {
  focus();
  const { response } = await dialog.showMessageBox(parent, {
    type: 'question', title: modeNames[mode], message: 'Allow the AI to use this action mode for this target?',
    detail: target, buttons: ['Cancel', 'Allow'], cancelId: 0, defaultId: 0, signal,
  });
  return response === 1 && !signal.aborted;
}

function reviewTarget(ports: ConsentPorts, { mode, target, caller }: Target & { caller: CommandCaller }) {
  const ask = caller.chatScope?.approveInChat;
  if (!ask) {
    const owner = ownerWindow(ports, { mode, target, caller });
    return { signal: owner.signal, confirm: () => askOwner(ports, { ...owner, mode, target }) };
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
    let accepted = false;
    try {
      report({ pending: true });
      accepted = await confirm() && !signal.aborted && store.enabled(mode);
      if (!accepted) throw new Error('The action mode permission was declined.');
      store.permit(mode, target, true);
      changed();
    } finally {
      pending.delete(key);
      report({ pending: false, decision: accepted ? 'approved' : 'declined' });
    }
  };
}

function chooseOtherMode({ input, siteMode, computer }: {
  input: ActionRoute; siteMode: (site: string) => ActionChoice | undefined; computer: (app?: string) => ActionChoice | null;
}) {
  const web = input.site ? siteMode(actionTarget('browser-tab', input.site)) : undefined;
  if (web && (web.active || web.mode === 'isolated-browser')) return web;
  const desktop = input.app || input.computer ? computer(input.app) : null;
  return desktop?.active ? desktop : web ?? desktop;
}

function resultOutcome(result: unknown): ActionAuditOutcome {
  if (!result || typeof result !== 'object' || !('status' in result)) return 'completed';
  if (result.status === 'declined') return 'declined';
  if (result.status === 'human_action_required') return 'stopped';
  return ['unavailable', 'navigate_first', 'failed', 'invalid_value', 'submission_unconfirmed'].includes(String(result.status)) ? 'failed' : 'completed';
}

export function bindActionRouter({ store, resources, changed, ...ports }: Parameters<typeof createConsent>[0] & { resources: Resources }) {
  const consent = createConsent({ store, changed, ...ports });
  const choice = (mode: ActionMode, target: string, active: boolean): ActionChoice => ({
    mode, target, active, permission: store.permission(mode, target) ? 'allowed' : 'ask',
  });
  const siteMode = (target: string) => {
    const isolated = store.enabled('isolated-browser') && resources.isolated();
    const shared = store.enabled('browser-tab') && resources.sharedAvailable();
    if (isolated && store.browser() === 'isolated-browser') return choice('isolated-browser', target, false);
    if (shared && resources.shared() === target) return choice('browser-tab', target, true);
    if (isolated) return choice('isolated-browser', target, false);
    if (shared) return choice('browser-tab', target, false);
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
    route, siteMode, consent,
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
