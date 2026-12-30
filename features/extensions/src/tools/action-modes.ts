import { revisionBinding, CommandRefusal } from '@difm/commands';
import { z } from 'zod';
import { actionMode, actionModeRequest, actionRoute, type ActionChoice, type ActionMode, type ActionModeState, type RuntimeId, type RuntimeStatus } from '@difm/contracts';
import { defineCommand, type Command } from '@difm/commands';
import type { CommandCaller } from './commands.ts';
import type { ActionModeStore } from '../adapters/action-modes/store.ts';

type RunLink = (runId: string) => { conversationId: string; messageId: string } | undefined;
type EnablePlugin<C extends CommandCaller> = (id: string, caller: C) => Promise<unknown>;
type ActionModes = {
  runtimePlugin(mode: ActionMode): string | null;
  pluginEnabled(input: { id: string }): boolean;
  install(id: RuntimeId): Promise<void>;
  remove(): Promise<void>;
  runtimes: { computerRuntime: { status(): Promise<RuntimeStatus> } };
  router: { route(input: z.output<typeof actionRoute>): ActionChoice | null };
  store: Pick<ActionModeStore, 'audit'>;
  toggle(mode: ActionMode, enabled: boolean): void;
  setChromeIntegration(enabled: boolean): void;
  permit(mode: ActionMode, target: string, allow: boolean): void;
  stop(mode: ActionMode): void;
  state(): ActionModeState;
};

async function enableModePlugin<C extends CommandCaller>(enable: EnablePlugin<C>, modes: ActionModes, mode: ActionMode, caller: C) {
  const id = modes.runtimePlugin(mode);
  if (id && !modes.pluginEnabled({ id })) await enable(id, caller);
}

const choice = z.object({ mode: actionMode, target: z.string(), permission: z.enum(['allowed', 'ask']), active: z.boolean() }).nullable();
const preview = z.object({ choice, announcement: z.string().nullable(), browser: z.literal('playwright').optional() });
const announcements = { plugin: null, 'browser-tab': 'Switching to Browser tab…',
  computer: 'Switching to Computer control…' } as const;
const proposed = (plan: ActionChoice | null) => ({ choice: plan, announcement: plan && announcements[plan.mode] });

function scopedRoute(modes: ActionModes, input: z.output<typeof actionRoute>, caller: CommandCaller) {
  const route = modes.router.route(input);
  if (caller.actor === 'agent' && route?.mode === 'browser-tab' && caller.chatScope?.browserControl !== 'codex-browser') return null;
  return route;
}

function proposedRoute(modes: ActionModes, input: z.output<typeof actionRoute>, caller: CommandCaller) {
  const route = scopedRoute(modes, input, caller);
  if (!route && input.site && caller.actor === 'agent' && caller.chatScope?.browserControl === 'playwright') {
    return { choice: null, browser: 'playwright' as const, announcement: 'Switching to the Do It For Me built-in browser…' };
  }
  return proposed(route);
}

async function runtimeRequest(modes: ActionModes, { action, id }: { action: 'runtime' | 'install' | 'remove'; id: RuntimeId }) {
  if (action === 'install') await modes.install(id);
  if (action === 'remove') await modes.remove();
  return modes.runtimes.computerRuntime.status();
}

function canManageFromChat(input: z.infer<typeof actionModeRequest>, caller: CommandCaller) {
  if (!caller.chatScope?.browserChat || 'id' in input) return false;
  return !('mode' in input) || input.mode === 'browser-tab';
}

function authorizeSettings(input: z.infer<typeof actionModeRequest>, caller: CommandCaller) {
  if (input.action === 'permission' && input.mode === 'browser-tab' && input.allowed) {
    throw new CommandRefusal('INPUT', 'Share and approve the tab from the Chrome extension.');
  }
  if (caller.actor === 'agent' && !canManageFromChat(input, caller)) {
    throw new CommandRefusal('INPUT', 'Manage action mode settings in the app. Use browser.ainsep_status to check browser access.');
  }
}

export function bindActionModeCommands<C extends CommandCaller>({ registry, modes, runLink, enable }: { registry: { register(definition: Command<C>): void }; modes: ActionModes; runLink: RunLink; enable: EnablePlugin<C> }) {
  const command = defineCommand<C>();
  registry.register(command({ id: 'action.route', description: 'Choose the safest capable action mode (plugin, browser-tab, built-in Playwright browser, or computer control) for a task.\nUse when: deciding whether to act via a discovered plugin, a shared Chrome tab, the built-in browser, or computer control before taking action.\nDon\'t use when: reading or changing action-mode settings (use action.settings) or checking live AINSEP browser status (use browser.ainsep_status).\nArguments: actionRoute object describing the target/site and any discovered plugin and exact tool that can serve the task.\nReturns: `{ choice: { mode, target, permission, active } | null, announcement: string | null, browser?: "playwright" }`; say any returned `announcement` before using the selected mode (owner permissions still apply).\nSide effects: none (read-only).\nFails when: CommandRefusal(\'INPUT\') if actionRoute fields fail validation.\nKeywords: route action mode, choose browser or plugin, safest tool mode. Example requests: "decide whether to use a plugin or browser for this site"; "which action mode should I use to open this portal?".',
    input: actionRoute, output: preview, risk: 'read', apply: (input, caller) => proposedRoute(modes, input, caller),
  }));
  registry.register(command({ id: 'action.settings', description: 'Read or update Settings → How the AI can act, including mode toggles, permissions, Claude in Chrome integration, audit log, and computer runtime.\nUse when: reading action-mode state (`action: "state"`), toggling Claude in Chrome (`action: "chromeIntegration"`), or managing browser-tab/mode settings and audit logs.\nDon\'t use when: routing a single task to a mode (use action.route) or checking live AINSEP tab/connection availability (use browser.ainsep_status).\nArguments: actionModeRequest discriminated by `action` (`"state"`, `"audit"`, `"preview"`, `"toggle"`, `"chromeIntegration"`, `"permission"`, `"stop"`, `"runtime"`, `"install"`, `"remove"`). From chat, only `browserChat` scopes may manage non-runtime settings for `browser-tab`.\nReturns: current ActionModeState (or preview choice, audit log with conversation/message links, or computer runtime status depending on `action`).\nSide effects: read-only for `state`/`audit`/`preview`/`runtime`; otherwise updates action-mode preferences, enables runtime plugins, or installs/removes computer runtime (`toggle` with `enabled: true` is external risk with approval).\nFails when: CommandRefusal(\'INPUT\') if granting `browser-tab` permission directly (must approve from Chrome extension), if an agent lacks `browserChat` scope or targets non-`browser-tab` modes, or on invalid schema; CommandApprovalError if declined/cancelled; CommandRefusal(\'CHANGED\') if toggle state changed before apply; CommandRefusal(\'BUSY\') during undo.\nKeywords: action mode settings, browser access settings, claude in chrome preference. Example requests: "check my How the AI can act settings"; "turn off Claude in Chrome for future runs".',
    approvalBinding: revisionBinding('1', 'action.settings', actionModeRequest, (input) => {
      if (input.action !== 'toggle') return 'none';
      const plugin = modes.runtimePlugin(input.mode);
      return JSON.stringify([modes.state().enabled[input.mode], plugin && modes.pluginEnabled({ id: plugin })]);
    }),
    input: actionModeRequest, output: z.unknown(), risk: 'local-reversible',
    approvalCopy: { title: 'Enable browser access?', summary: 'Allow the Do It For Me Chrome extension to be used from chat.', actionVerb: 'Enable browser' },
    riskFor: (input) => input.action === 'toggle' && input.enabled ? 'external'
      : ['state', 'audit', 'preview', 'runtime'].includes(input.action) ? 'read' : 'local-reversible',
    apply: async (input, caller) => {
      authorizeSettings(input, caller);
      if ('id' in input) return runtimeRequest(modes, input);
      if (input.action === 'preview') return scopedRoute(modes, input.input, caller);
      if (input.action === 'audit') {
        const audit = modes.store.audit();
        return { ...audit, runs: audit.runs.map((run) => ({ ...run, ...runLink(run.id) })) };
      }
      if (input.action === 'toggle') {
        if (input.enabled) await enableModePlugin(enable, modes, input.mode, caller);
        modes.toggle(input.mode, input.enabled);
      }
      if (input.action === 'chromeIntegration') modes.setChromeIntegration(input.enabled);
      if (input.action === 'permission') modes.permit(input.mode, input.target, input.allowed);
      if (input.action === 'stop') modes.stop(input.mode);
      return modes.state();
    },
  }));

}
