import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { redactData, redactError } from '../../contracts/redaction.ts';
import { command, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
import type { BrowserWindow, Dialog } from 'electron';
import type { DesktopRunScope } from '../desktop-agent-turn-policy.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import type { BrowserProvider, BrowserStep } from '../../contracts/browser-provider.ts';
import type { ActionModes } from '../action-modes/wiring.ts';
import { bindBrowserSelection } from './selection.ts';

const plugin = { id: 'browser-tab' };
type Definition = Omit<ToolRegistration['descriptor'], 'id'>;

type BrowserPorts = {
  userData: string;
  unshareableOrigin?: string;
  enabled: () => boolean;
  active: (origin?: string) => void;
  approve: (input: { origin: string; signal: AbortSignal }) => Promise<boolean>;
};

type Engine = { provider: BrowserProvider; close: () => Promise<void> };
type BrowserModule = { commands: Record<string, Definition>; validateInput: (id: string, input: unknown) => boolean; startBrowserTab: (ports: BrowserPorts) => Promise<Engine> };
type IsolatedModule = { createIsolatedBrowser: (ports: { runtime: string; userData: string; allowed: (origin: string) => boolean; active: (active: boolean) => void; banner: () => string }) => Engine };
type BrowserScope = (input: { runId: string }) => DesktopRunScope | null;

function submissionReview(caller: CommandCaller): BrowserStep['approveSubmission'] {
  const { chatScope, tool } = caller;
  const signal = caller.signal ?? tool?.context.signal;
  const ask = chatScope?.approveInChat;
  if (!signal || !ask) return;
  return async (form) => {
    // Display the exact payload the isolated provider will send. Keep secret-bearing forms human-only.
    if (JSON.stringify(redactData(form)) !== JSON.stringify(form)) return false;
    const report = tool?.options?.onApprovalStateChange;
    let accepted = false;
    report?.({ pending: true });
    try {
      accepted = await ask({ signal, descriptor: { id: 'tab.submit', metadata: {
        title: 'Submit website form?', summary: 'Review the destination and fields before sending them to the website.', actionVerb: 'Submit form',
      } }, details: [{ label: 'Destination', value: form.url }, { label: 'Form button', value: form.label }, ...form.fields] }) && !signal.aborted;
      return accepted;
    } finally {
      report?.({ pending: false, decision: accepted ? 'approved' : 'declined' });
    }
  };
}

// The Chrome companion requests sharing from its own toolbar, outside a chat turn.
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

function tools({ commands, validateInput, selection, scopeOf, enabled, registry }: Pick<BrowserModule, 'commands' | 'validateInput'> & {
  selection: ReturnType<typeof bindBrowserSelection>; scopeOf: BrowserScope; enabled: () => boolean; registry: DesktopRegistry;
}): ToolRegistration[] {
  const eligible = ({ runId }: { runId: string }) => {
    const scope = scopeOf({ runId });
    return scope?.browserChat && enabled() ? scope.libraryChatId : undefined;
  };
  return Object.entries(commands).map(([id, definition]) => {
    const operation = selection.supports(id)!;
    const inputSchema = z.record(z.string(), z.unknown()).parse(definition.inputSchema);
    registry.register(command({
      id, description: definition.description ?? id, inputSchema, risk: definition.readOnly ? 'read' : 'local-reversible',
      input: z.json().refine((input) => validateInput(id, input), id === 'tab.wait_for'
        ? 'For visible or hidden, provide exactly one of text or ref and at most 30000 ms. For resumed, omit both.'
        : 'Invalid browser arguments. Use the tool schema and a reference from a fresh snapshot.'), output: z.json(),
      apply: async (input, caller) => {
        const { tool, actor } = caller;
        const runId = tool?.context.run.id;
        const chatId = runId && eligible({ runId });
        if (actor !== 'agent' || !chatId || !tool) throw new ToolInputError({ message: 'Enable a browser action mode and use it from chat.' });
        if (JSON.stringify(redactData(input)) !== JSON.stringify(input)) throw new ToolInputError({ message: 'Enter credentials and other secrets directly in Chrome.' });
        const scoped: CommandCaller = { ...caller, chatScope: scopeOf({ runId }) ?? undefined };
        const result = await selection.execute(operation, { input, chatId, signal: tool.context.signal,
          report: tool.options?.onApprovalStateChange, approveSubmission: id === 'tab.submit' ? submissionReview(scoped) : undefined }, scoped);
        return z.json().parse(redactData(result));
      },
    }));
    return {
      descriptor: { ...definition, id, timeoutMs: id === 'tab.wait_for' ? 135_000 : 125_000 },
      policy: { authorize: ({ principal, run }) => principal.id === 'desktop-operator' && eligible({ runId: run.id }) ? 'allow' : 'deny' },
      handler: async (context, options) => registry.invoke(id, context.input, { actor: 'agent', origin: 'ai-run', scope: eligible({ runId: context.run.id }) ?? context.run.id,
        turn: context.run.id, signal: context.signal, tool: { context, options } }),
    };
  });
}

export async function startBrowserCompanion({ userData, platform, packages, dialog, window, focus, logger, unshareableOrigin, modes, t }: {
  userData: string; platform: NodeJS.Platform; packages: PluginPackages; unshareableOrigin?: string; modes: ActionModes; t?: (key: string) => string;
  dialog: Pick<Dialog, 'showMessageBox'>; window: () => BrowserWindow | undefined; focus: () => void; logger: Pick<Console, 'error'>;
}) {
  const bundled = () => {
    const installed = packages.find(plugin);
    return installed?.bundled === true && installed.enabled;
  };
  const root = path.join(packages.bundledDir, plugin.id);
  const { commands, validateInput, startBrowserTab } = await import(pathToFileURL(path.join(root, 'bridge.mjs')).href) as BrowserModule;
  const { createIsolatedBrowser } = await import(pathToFileURL(path.join(root, 'isolated.mjs')).href) as IsolatedModule;
  const sharedEnabled = () => bundled() && modes.store.enabled('browser-tab');
  const isolatedEnabled = () => bundled() && modes.store.enabled('isolated-browser') && modes.runtimes.browserSupported;
  const isolated = createIsolatedBrowser({
    runtime: modes.runtimes.browserRuntime.root, userData,
    allowed: (origin) => isolatedEnabled() && origin !== unshareableOrigin && modes.store.permission('isolated-browser', origin),
    active: (value) => modes.publishActive('isolated-browser', value ? 'active' : undefined),
    banner: () => t?.('AI is browsing in a separate window') ?? 'AI is browsing in a separate window',
  });
  const share = approveShare({ dialog, window, focus });
  let shared: Engine | undefined;
  if (platform === 'linux' || platform === 'darwin') {
    try {
      shared = await startBrowserTab({ userData, enabled: sharedEnabled, unshareableOrigin,
        active: (origin) => modes.publishActive('browser-tab', origin),
        approve: async (input) => {
          if (!await share(input) || !sharedEnabled()) return false;
          modes.permit('browser-tab', input.origin, true);
          return true;
        },
      });
    } catch (error) { logger.error('[difm] Chrome companion could not start', redactError(error)); }
  }
  modes.setSharedAvailable(() => Boolean(shared && sharedEnabled()));
  const selection = bindBrowserSelection({ modes, shared: shared?.provider, isolated: isolated.provider, unshareableOrigin });
  const enabled = () => Boolean((shared && sharedEnabled()) || isolatedEnabled());
  return { enabled, loginTarget: selection.loginTarget, stop: selection.stop, pluginChanged: () => {
    if (!sharedEnabled()) selection.stop('browser-tab');
    if (!isolatedEnabled()) selection.stop('isolated-browser');
  }, close: async () => { await Promise.all([shared?.close(), isolated.close()]); },
    tools: ({ scopeOf, registry }: { scopeOf: BrowserScope; registry: DesktopRegistry }) => tools({ commands, validateInput, selection, enabled, scopeOf, registry }) };
}

export type BrowserCompanion = Awaited<ReturnType<typeof startBrowserCompanion>>;
