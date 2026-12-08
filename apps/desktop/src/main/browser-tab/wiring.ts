import type { EvalBrowser } from '../../contracts/ainsep-browser.ts';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { redactData, redactError } from '../../contracts/redaction.ts';
import { command, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
import type { BrowserWindow, Dialog } from 'electron';
import type { ApprovalProposal } from '../chat-approval-cards.ts';
import type { DesktopRunScope } from '../desktop-agent-turn-policy.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import { browserOperations, type BrowserProvider, type BrowserStep } from '../../contracts/browser-provider.ts';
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
type BrowserModule = { commands: Record<string, Definition>; validateInput: (id: string, input: unknown) => boolean; openSharedBrowser: (ports: BrowserPorts & { platform: NodeJS.Platform; fixture: boolean; onError: (error: unknown) => void }) => Promise<Engine | undefined> };
type BrowserScope = (input: { runId: string }) => DesktopRunScope | null;

async function reviewBrowserAction(proposal: Omit<ApprovalProposal, 'signal'>, caller: CommandCaller) {
  const { chatScope, signal, tool } = caller;
  const ask = chatScope?.approveInChat;
  if (!signal || !ask || JSON.stringify(redactData(proposal.details)) !== JSON.stringify(proposal.details)) return false;
  const report = tool?.options?.onApprovalStateChange ?? (() => {});
  report({ pending: true });
  let approved = false;
  try {
    approved = await ask({ ...proposal, signal }) && !signal.aborted;
    return approved;
  } finally {
    report({ pending: false, decision: approved ? 'approved' : 'declined' });
  }
}

function submissionReview(caller: CommandCaller): BrowserStep['approveSubmission'] {
  return (form) => reviewBrowserAction({
    descriptor: { id: 'tab.submit', metadata: {
      title: 'Submit website form?', summary: 'Review the destination and fields before sending them to the website.', actionVerb: 'Submit form',
    } },
    details: [{ label: 'Destination', value: form.url }, { label: 'Form button', value: form.label }, ...form.fields.map(({ label, value }) => ({ label, value }))],
  }, caller);
}

function registerBrowserReview(registry: DesktopRegistry, evalBrowser?: EvalBrowser) {
  registry.register(command({
    id: 'action.reviewBrowser',
    description: 'For Claude in Chrome, the shared DIFM Chrome tab on Codex, or the isolated AINSEP fixture, ask the owner in chat to approve a specific submission, post, send, purchase, deletion, account change or download. Supply the exact page URL and intended effect, including content, recipient, price or records when relevant. If declined, stop. On live AINSEP use its inline confirmation instead.',
    input: z.strictObject({ url: z.url({ protocol: /^https?$/u }).refine((value) => {
      const url = new URL(value);
      return !url.username && !url.password;
    }), action: z.string().trim().min(1).max(6000) }),
    output: z.strictObject({ approved: z.boolean() }), risk: 'local-reversible',
    apply: async (input, caller) => {
      if (caller.actor !== 'agent' || !caller.chatScope?.browserChat) return { approved: false };
      const { browserControl } = caller.chatScope;
      const eligible = evalBrowser ? new URL(input.url).origin === evalBrowser.ainsep?.origin
        : browserControl === 'claude-in-chrome' || browserControl === 'codex-browser';
      if (!eligible) return { approved: false };
      const approved = await reviewBrowserAction({
        descriptor: { id: 'action.reviewBrowser', metadata: {
          title: 'Approve this browser action?', summary: 'Review what will change on the website.', actionVerb: 'Approve',
        } },
        details: [{ label: 'Destination', value: input.url }, { label: 'Action', value: input.action }],
      }, caller);
      return { approved };
    },
  }));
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

function tools({ commands, validateInput, selection, scopeOf, availableFor, registry }: Pick<BrowserModule, 'commands' | 'validateInput'> & {
  selection: ReturnType<typeof bindBrowserSelection>; scopeOf: BrowserScope; availableFor: (chatId: string) => boolean; registry: DesktopRegistry;
}): ToolRegistration[] {
  const eligible = ({ runId }: { runId: string }) => {
    const scope = scopeOf({ runId });
    if (scope?.browserControl === 'codex-browser' && scope.libraryChatId && availableFor(scope.libraryChatId)) return scope.libraryChatId;
  };
  return Object.entries(commands).map(([id, definition]) => {
    const operation = browserOperations.find((value) => id === `tab.${value}`)!;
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
        if (actor !== 'agent' || !chatId || !tool) throw new ToolInputError({ message: 'Enable a browser action mode and use the DIFM Chrome extension from chat.' });
        if (JSON.stringify(redactData(input)) !== JSON.stringify(input)) throw new ToolInputError({ message: 'Enter credentials and other secrets directly in Chrome.' });
        const scoped: CommandCaller = { ...caller, chatScope: scopeOf({ runId }) ?? undefined };
        const result = await selection.execute(operation, { input, chatId, signal: tool.context.signal,
          report: tool.options?.onApprovalStateChange, approveSubmission: submissionReview(scoped) }, scoped);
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

export async function startBrowserCompanion({ userData, platform, packages, dialog, window, focus, logger, unshareableOrigin, modes, evalBrowser }: {
  userData: string; platform: NodeJS.Platform; packages: PluginPackages; unshareableOrigin?: string; modes: ActionModes; evalBrowser?: EvalBrowser;
  dialog: Pick<Dialog, 'showMessageBox'>; window: () => BrowserWindow | undefined; focus: () => void; logger: Pick<Console, 'error'>;
}) {
  const bundled = () => {
    const installed = packages.find(plugin);
    return installed?.bundled === true && installed.enabled;
  };
  const root = path.join(packages.bundledDir, plugin.id);
  const { commands, validateInput, openSharedBrowser } = await import(pathToFileURL(path.join(root, 'bridge.mjs')).href) as BrowserModule;
  const sharedEnabled = () => bundled() && modes.store.enabled('browser-tab');
  const share = approveShare({ dialog, window, focus });
  const shared = await openSharedBrowser({ userData, enabled: sharedEnabled, unshareableOrigin, platform, fixture: Boolean(evalBrowser),
    active: (origin) => modes.publishActive('browser-tab', origin),
    approve: async (input) => {
      if (!await share(input) || !sharedEnabled()) return false;
      modes.permit('browser-tab', input.origin, true);
      return true;
    },
    onError: (error) => logger.error('[difm] Chrome companion could not start', redactError(error)),
  });
  modes.setSharedAvailable(() => Boolean(shared && sharedEnabled()));
  const selection = bindBrowserSelection({ modes, shared: shared?.provider, unshareableOrigin });
  const enabled = () => Boolean(shared && sharedEnabled());
  const availableFor = (chatId: string) => enabled() && shared?.provider.availableFor?.(chatId) === true;
  return { enabled, availableFor, chromeIntegration: modes.store.chromeIntegration,
    guidance: () => {
      const installed = packages.find(plugin);
      if (evalBrowser) return '';
      return installed?.bundled ? installed.contributions?.desktopGuidance ?? '' : '';
    },
    loginTarget: selection.loginTarget, stop: selection.stop, pluginChanged: () => {
    if (!sharedEnabled()) selection.stop();
  }, close: async () => { await shared?.close(); },
    tools: ({ scopeOf, registry }: { scopeOf: BrowserScope; registry: DesktopRegistry }) => {
      registerBrowserReview(registry, evalBrowser);
      return evalBrowser ? [] : tools({ commands, validateInput, selection, availableFor, scopeOf, registry });
    } };
}

export type BrowserCompanion = Awaited<ReturnType<typeof startBrowserCompanion>>;
