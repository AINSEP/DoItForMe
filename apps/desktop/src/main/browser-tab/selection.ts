import { ToolInputError } from '@jini-ai/core';
import type { BrowserOperation, BrowserProvider, BrowserStep } from '../../contracts/browser-provider.ts';
import type { LoginBrowserFields, LoginTarget } from '../../contracts/logins.ts';
import type { ActionModes } from '../action-modes/wiring.ts';
import type { CommandCaller } from '../commands/service.ts';

export function bindBrowserSelection({ modes, shared, unshareableOrigin }: {
  modes: ActionModes; shared?: BrowserProvider; unshareableOrigin?: string;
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
        'The DIFM Chrome extension is not sharing a tab. Open the site in your Chrome, choose Share this tab in the DIFM extension and approve the share in DIFM.' };
      return modes.router.perform({ mode, target, operation: `tab.${operation}`, caller, existingGrant: true },
        () => shared[operation](step));
    },
  };
}
