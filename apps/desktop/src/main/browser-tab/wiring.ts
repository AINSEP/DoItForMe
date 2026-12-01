import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ToolInputError, type ToolExecutionOptions, type ToolRegistration } from '@jini-ai/core';
import type { BrowserWindow, Dialog } from 'electron';
import type { DesktopRunScope } from '../desktop-agent-turn-policy.ts';
import type { PluginPackages } from '../plugins/packages.ts';

const plugin = { id: 'browser-tab' };
type Definition = Omit<ToolRegistration['descriptor'], 'id'>;
type ApprovalReporter = ToolExecutionOptions['onApprovalStateChange'];

type BrowserPorts = {
  userData: string;
  unshareableOrigin?: string;
  enabled: () => boolean;
  approve: (input: { origin: string; signal: AbortSignal }) => Promise<boolean>;
};

type Engine = {
  run: (input: { command: string; input: unknown; chatId: string; signal: AbortSignal; report: ApprovalReporter }) => Promise<unknown>;
  pluginChanged: () => void;
  close: () => Promise<void>;
};

type BrowserModule = { commands: Record<string, Definition>; startBrowserTab: (ports: BrowserPorts) => Promise<Engine> };
type BrowserScope = (input: { runId: string }) => DesktopRunScope | null;

function approveShare({ dialog, window, focus }: { dialog: Pick<Dialog, 'showMessageBox'>; window: () => BrowserWindow | undefined; focus: () => void }) {
  return async ({ origin, signal: lifetime }: { origin: string; signal: AbortSignal }) => {
    const parent = window();
    if (!parent || parent.isDestroyed() || lifetime.aborted) return false;
    const signal = AbortSignal.any([lifetime, AbortSignal.timeout(120_000)]);
    focus();
    const { response } = await dialog.showMessageBox(parent, {
      type: 'question', title: 'Share Chrome tab', message: 'Let AI assist in this Chrome tab?',
      detail: `${origin}\n\nThe AI can read the page and perform supported actions in this tab. Use Stop in Chrome to revoke access.`,
      buttons: ['Cancel', 'Allow this tab'], defaultId: 0, cancelId: 0, signal,
    });
    return response === 1 && !signal.aborted;
  };
}

function tools({ commands, engine, scopeOf, enabled }: Pick<BrowserModule, 'commands'> & { engine: Engine; scopeOf: BrowserScope; enabled: () => boolean }): ToolRegistration[] {
  const eligible = ({ runId }: { runId: string }) => {
    const scope = scopeOf({ runId });
    return scope?.toolProfile === 'full' && !scope.task && !scope.scheduled && !scope.channelMessage ? scope : null;
  };
  return Object.entries(commands).map(([id, definition]) => ({
    descriptor: { ...definition, id, timeoutMs: id === 'tab.wait_for' ? 135_000 : 30_000 },
    policy: { authorize: ({ principal, run }) => principal.id === 'desktop-operator' && eligible({ runId: run.id })?.libraryChatId ? 'allow' : 'deny' },
    handler: async ({ input, run, signal }, options) => {
      const scope = eligible({ runId: run.id });
      if (!scope?.libraryChatId || !enabled()) throw new ToolInputError({ message: 'Enable Chrome Tab and use it from the desktop chat.' });
      try {
        return await engine.run({ command: id, input, chatId: scope.libraryChatId, signal, report: options?.onApprovalStateChange });
      } catch (error) {
        throw new ToolInputError({ message: error instanceof Error ? error.message : 'The Chrome step failed.' });
      }
    },
  }));
}

export async function startBrowserCompanion({ assetsDir, userData, platform, packages, dialog, window, focus, logger, unshareableOrigin }: {
  assetsDir: string; userData: string; platform: NodeJS.Platform; packages: PluginPackages; unshareableOrigin?: string;
  dialog: Pick<Dialog, 'showMessageBox'>; window: () => BrowserWindow | undefined; focus: () => void; logger: Pick<Console, 'error'>;
}) {
  if (platform !== 'linux' && platform !== 'darwin') return;
  const enabled = () => packages.enabled(plugin) && packages.get(plugin).bundled === true;
  try {
    const { commands, startBrowserTab } = await import(pathToFileURL(path.join(assetsDir, 'browser-tab', 'bridge.mjs')).href) as BrowserModule;
    const engine = await startBrowserTab({ userData, enabled, unshareableOrigin, approve: approveShare({ dialog, window, focus }) });
    return { enabled, ids: new Set(Object.keys(commands)), pluginChanged: engine.pluginChanged, close: engine.close,
      tools: (scopeOf: BrowserScope) => tools({ commands, engine, enabled, scopeOf }) };
  } catch (error) {
    logger.error('[difm] Chrome companion could not start', error);
  }
}

export type BrowserCompanion = Awaited<ReturnType<typeof startBrowserCompanion>>;
