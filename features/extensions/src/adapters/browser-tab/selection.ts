import { ToolInputError } from '@jini-ai/core';
import type { BrowserOperation, BrowserProvider, BrowserStep } from '@difm/contracts';
import type { LoginBrowserFields, LoginTarget } from '@difm/contracts';
import type { ActionMode } from '@difm/contracts';
import type { ActionModeStore } from '../action-modes/store.ts';
import type { ActionRouter } from '../action-modes/router.ts';
import type { CommandCaller } from '../../tools/commands.ts';

export function bindBrowserSelection({ modes, shared, unshareableOrigin }: {
  modes: { router: ActionRouter; store: Pick<ActionModeStore, 'enabled' | 'permission'>; publishActive(mode: ActionMode): void }; shared?: BrowserProvider; unshareableOrigin?: string;
}) {
  const mode = 'browser-tab';
  const enabled = () => modes.store.enabled(mode);
  return {
    stop() {
      shared?.stop();
      modes.publishActive(mode);
    },
    loginTarget(chatId: string, fields: Omit<LoginBrowserFields, 'origin'>): LoginTarget | undefined {
      const origin = shared?.origin();
      if (!origin || origin === unshareableOrigin || !shared?.fillLogin || !enabled()) return;
      const fill = shared.fillLogin;
      return { origin, fill: async (credentials, signal) => {
        if (shared.origin() !== origin || !enabled()) return { status: 'origin_mismatch' };
        if (!modes.store.permission(mode, origin)) return { status: 'unavailable' };
        return fill({ input: { ...fields, origin }, credentials, chatId, signal });
      } };
    },
    async execute(operation: BrowserOperation, step: BrowserStep, caller: CommandCaller) {
      const { url } = step.input as { url?: string };
      if (url && URL.canParse(url) && new URL(url).origin === unshareableOrigin) {
        throw new ToolInputError({ message: 'Use a website other than the Do It For Me app.' });
      }
      const target = shared?.origin();
      if (!shared || !target) return { status: 'unavailable', instruction:
        'The Do It For Me Chrome extension is not sharing a tab. Open the site in your Chrome, choose Share this tab in the Do It For Me extension and approve the share in Do It For Me.' };
      return modes.router.perform({ mode, target, operation: `tab.${operation}`, caller, existingGrant: true },
        () => shared[operation](step));
    },
  };
}
