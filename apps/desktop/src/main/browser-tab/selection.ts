import { ToolInputError } from '@jini-ai/core';
import { browserOperations, type BrowserOperation, type BrowserProvider, type BrowserStep } from '../../contracts/browser-provider.ts';
import type { LoginBrowserFields, LoginTarget } from '../../contracts/logins.ts';
import type { ActionModes } from '../action-modes/wiring.ts';
import type { CommandCaller } from '../commands/service.ts';

type SelectionPorts = { modes: ActionModes; shared?: BrowserProvider; isolated?: BrowserProvider; unshareableOrigin?: string };
type BrowserMode = 'browser-tab' | 'isolated-browser';

function requestOrigin(url: string | undefined, blockedOrigin: string | undefined) {
  if (!url || !URL.canParse(url)) return undefined;
  const origin = new URL(url).origin;
  if (origin === blockedOrigin) throw new ToolInputError({ message: 'Use a website other than the Do It For Me app.' });
  return origin;
}

function targetFor({ shared, isolated, unshareableOrigin }: SelectionPorts, prior: BrowserMode | undefined, step: BrowserStep) {
  const { url } = step.input as { url?: string };
  const requested = requestOrigin(url, unshareableOrigin);
  const current = prior === 'isolated-browser' ? isolated?.origin() : shared?.origin();
  const target = requested ?? current ?? shared?.origin();
  if (!target) throw new ToolInputError({ message: 'Share a Chrome tab or call tab.navigate with an approved site for isolated browsing.' });
  return { target, navigating: url !== undefined };
}

function providerFor({ modes, shared, isolated }: SelectionPorts, mode: BrowserMode | undefined, operation: BrowserOperation, target: string) {
  if (!mode) throw new ToolInputError({ message: 'Enable a browser action mode first.' });
  const provider = mode === 'isolated-browser' ? isolated : shared;
  if (!provider?.capabilities[operation]) throw new ToolInputError({ message: 'This browser provider is unavailable for that operation.' });
  if (mode === 'isolated-browser' && !modes.runtimes.browserRuntime.ready()) {
    throw new ToolInputError({ message: 'Install the optional isolated browser runtime in Settings → How the AI can act.' });
  }
  const auditTarget = mode === 'browser-tab' ? shared?.origin() : target;
  if (!auditTarget) throw new ToolInputError({ message: 'Share the Chrome tab and approve it first.' });
  return { mode, provider, auditTarget };
}

export function bindBrowserSelection(ports: SelectionPorts) {
  const { modes, shared, isolated } = ports;
  const current = new Map<string, BrowserMode>();
  const stop = (mode: BrowserMode) => {
    for (const [chatId, selected] of current) if (mode === selected) current.delete(chatId);
    (mode === 'browser-tab' ? shared : isolated)?.stop();
    modes.publishActive(mode);
  };
  return {
    stop,
    loginTarget(chatId: string, fields: Omit<LoginBrowserFields, 'origin'>): LoginTarget | undefined {
      const mode = current.get(chatId);
      if (!mode || !modes.store.enabled(mode)) return;
      const provider = mode === 'isolated-browser' ? isolated : shared;
      const origin = provider?.origin();
      if (!origin || origin === ports.unshareableOrigin || !provider?.fillLogin) return;
      const fill = provider.fillLogin;
      return { origin, fill: async (credentials, signal) => {
        if (current.get(chatId) !== mode || provider.origin() !== origin || !modes.store.enabled(mode)) return { status: 'origin_mismatch' };
        if (!modes.store.permission(mode, origin)) return { status: 'unavailable' };
        return fill({ input: { ...fields, origin }, credentials, chatId, signal });
      } };
    },
    async execute(operation: BrowserOperation, step: BrowserStep, caller: CommandCaller) {
      const prior = current.get(step.chatId);
      const { target, navigating } = targetFor(ports, prior, step);
      const selected = !navigating && prior && modes.store.enabled(prior) ? prior : modes.router.siteMode(target)?.mode;
      const { mode, provider, auditTarget } = providerFor(ports, selected === 'browser-tab' || selected === 'isolated-browser' ? selected : undefined, operation, target);
      const result = await modes.router.perform({ mode, target: auditTarget, operation: `tab.${operation}`, caller, existingGrant: mode === 'browser-tab' },
        () => provider[operation](step));
      current.delete(step.chatId);
      current.set(step.chatId, mode);
      if (current.size > 200) current.delete(current.keys().next().value!);
      return result;
    },
    supports: (command: string) => browserOperations.find((operation) => command === `tab.${operation}`),
  };
}
