import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ToolInputError, type ToolExecutionOptions, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { redactData, redactError } from '../../contracts/redaction.ts';
import { command, type DesktopRegistry } from '../commands/service.ts';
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

type BrowserModule = { commands: Record<string, Definition>; validateInput: (id: string, input: unknown) => boolean; startBrowserTab: (ports: BrowserPorts) => Promise<Engine> };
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

function tools({ commands, validateInput, engine, scopeOf, enabled, registry }: Pick<BrowserModule, 'commands' | 'validateInput'> & {
  engine: Engine; scopeOf: BrowserScope; enabled: () => boolean; registry: DesktopRegistry;
}): ToolRegistration[] {
  const eligible = ({ runId }: { runId: string }) => {
    const scope = scopeOf({ runId });
    return scope?.browserChat && enabled() ? scope.libraryChatId : undefined;
  };
  return Object.entries(commands).map(([id, definition]) => {
    const inputSchema = z.record(z.string(), z.unknown()).parse(definition.inputSchema);
    registry.register(command({
      id, description: definition.description ?? id, inputSchema, risk: definition.readOnly ? 'read' : 'local-reversible',
      input: z.json().refine((input) => validateInput(id, input), 'Invalid Chrome tab arguments.'), output: z.json(),
      apply: async (input, { tool, actor }) => {
        const runId = tool?.context.run.id;
        const chatId = runId && eligible({ runId });
        if (actor !== 'agent' || !chatId || !tool) throw new ToolInputError({ message: 'Enable Chrome Tab and use it from the desktop chat.' });
        if (JSON.stringify(redactData(input)) !== JSON.stringify(input)) throw new ToolInputError({ message: 'Enter credentials and other secrets directly in Chrome.' });
        const result = await engine.run({ command: id, input, chatId, signal: tool.context.signal, report: tool.options?.onApprovalStateChange });
        return z.json().parse(redactData(result));
      },
    }));
    return {
      descriptor: { ...definition, id, timeoutMs: id === 'tab.wait_for' ? 135_000 : 30_000 },
      policy: { authorize: ({ principal, run }) => principal.id === 'desktop-operator' && eligible({ runId: run.id }) ? 'allow' : 'deny' },
      handler: async (context, options) => registry.invoke(id, context.input, { actor: 'agent', scope: eligible({ runId: context.run.id }) ?? context.run.id,
        turn: context.run.id, signal: context.signal, tool: { context, options } }),
    };
  });
}

export async function startBrowserCompanion({ assetsDir, userData, platform, packages, dialog, window, focus, logger, unshareableOrigin }: {
  assetsDir: string; userData: string; platform: NodeJS.Platform; packages: PluginPackages; unshareableOrigin?: string;
  dialog: Pick<Dialog, 'showMessageBox'>; window: () => BrowserWindow | undefined; focus: () => void; logger: Pick<Console, 'error'>;
}) {
  if (platform !== 'linux' && platform !== 'darwin') return;
  const enabled = () => packages.enabled(plugin) && packages.get(plugin).bundled === true;
  try {
    const { commands, validateInput, startBrowserTab } = await import(pathToFileURL(path.join(assetsDir, 'browser-tab', 'bridge.mjs')).href) as BrowserModule;
    const engine = await startBrowserTab({ userData, enabled, unshareableOrigin, approve: approveShare({ dialog, window, focus }) });
    return { enabled, pluginChanged: engine.pluginChanged, close: engine.close,
      tools: ({ scopeOf, registry }: { scopeOf: BrowserScope; registry: DesktopRegistry }) => tools({ commands, validateInput, engine, enabled, scopeOf, registry }) };
  } catch (error) {
    logger.error('[difm] Chrome companion could not start', redactError(error));
  }
}

export type BrowserCompanion = Awaited<ReturnType<typeof startBrowserCompanion>>;
