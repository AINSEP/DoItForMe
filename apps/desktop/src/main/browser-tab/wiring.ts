import { prepareChrome, type ScopeChrome } from './scheduled-chrome.ts';
import { permitsBackgroundTab } from '../background-browser.ts';
import type { EvalBrowser } from '../../contracts/ainsep-browser.ts';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { redactData, redactError } from '../../contracts/redaction.ts';
import { CommandRefusal, defineCommand, type CommandRegistry } from '@difm/commands';
import type { BrowserWindow, Dialog } from 'electron';
import { approvalLifetimeMs, type ActiveChatApproval, type ApprovalProposal, type AskChatApproval, type BrowserTurnGrant, type ChatFailureReporter, type ChatScopeReader, type CommandCaller, type CommandRegistrar } from '@difm/contracts';
import { type PluginPackages, bindBrowserSelection } from '../composition/bridges/extensions-adapters.ts';
import { browserOperations, type BrowserProvider, type BrowserStep } from '../../contracts/browser-provider.ts';
import type { ActionModes } from '../action-modes/wiring.ts';
import { builtInChromiumPath, launchChromium } from '../composition/bridges/extensions-browser.ts';

const command = defineCommand<CommandCaller>();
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
type BrowserModule = { commands: Record<string, Definition>; validateInput: (id: string, input: unknown) => boolean; openSharedBrowser: (ports: BrowserPorts & { platform: NodeJS.Platform; fixture: boolean; onError: (error: unknown) => void }) => Promise<Engine | undefined>;
  scheduledChrome: ScopeChrome;
  chromeArgs: string[];
  bindPlaywrightBrowser(ports: PlaywrightPorts): PlaywrightBrowser };
type BrowserScope = ChatScopeReader<BrowserTurnGrant>;
type BrowserRegistry = CommandRegistrar<CommandCaller> & Pick<CommandRegistry<CommandCaller>, 'invoke'>;
type PlaywrightBrowser = {
  run(runId: string, operation: typeof browserOperations[number], step: BrowserStep): Promise<unknown>;
  closeTurn(runId: string): Promise<void>;
  close(): Promise<unknown>;
};
type PlaywrightPorts = {
  launch: () => ReturnType<typeof launchChromium>;
  unshareableOrigin?: string;
  onError(error: unknown): void;
};

async function reviewBrowserAction(proposal: Omit<ApprovalProposal, 'signal' | 'refused'>, { signal, tool }: Pick<CommandCaller, 'signal' | 'tool'>, ask?: AskChatApproval) {
  if (!signal || !ask || JSON.stringify(redactData(proposal.details)) !== JSON.stringify(proposal.details)) return false;
  const report = tool?.options?.onApprovalStateChange ?? (() => {});
  report({ pending: true });
  let decision: 'approved' | 'declined' | 'expired' | 'abandoned' = 'abandoned';
  let refusal: 'declined' | 'expired' | 'abandoned' = 'abandoned';
  try {
    const approved = await ask({ ...proposal, signal, refused: (reason) => {
      refusal = reason;
    } }) && !signal.aborted;
    decision = approved ? 'approved' : signal.aborted ? 'abandoned' : refusal;
    return approved;
  } finally {
    report({ pending: false, decision });
  }
}

function submissionReview(caller: Pick<CommandCaller, 'signal' | 'tool'>, ask?: AskChatApproval, full?: boolean): BrowserStep['approveSubmission'] {
  return (form) => full
    ? Promise.resolve(Boolean(!caller.signal?.aborted && JSON.stringify(redactData(form)) === JSON.stringify(form)))
    : reviewBrowserAction({
    descriptor: { id: 'tab.submit', metadata: {
      title: 'Website form submission', summary: 'Review the destination and fields before sending them to the website.', actionVerb: 'Submit form',
    } },
    input: form, detailsAreComplete: true, details: [{ label: 'Destination', value: form.url }, { label: 'Form button', value: form.label }, ...form.fields.map(({ label, value }) => ({ label, value }))],
  }, caller, ask);
}

const interactiveReviewPaths = new Set(['ainsep', 'playwright', 'claude-in-chrome', 'codex-browser']);

export function registerBrowserReview(registry: CommandRegistrar<CommandCaller>, evalBrowser?: EvalBrowser) {
  registry.register(command({
    id: 'action.reviewBrowser',
    description: 'Request owner approval before a browser action that spends money, deletes, sends, or posts or publishes.\nUse when: about to run a script or click that would do one of those four things and the selected browser tool will not show a card for it.\nDon\'t use when: using AINSEP for a visible target it already reviews inline or using tab.submit to review sending the form fields; choosing which action mode to use — use action.route instead.\nArguments: url (required HTTP or HTTPS page URL with no embedded username or password) and action (required 1-6000 char description of the intended change, including content, recipient, price, or affected records).\nReturns: object with approved (boolean); stop immediately if approved is false.\nSide effects: displays an in-chat approval card and waits for the owner\'s decision; does NOT perform the browser action itself.\nFails when: url is not a clean HTTP(S) URL or action is empty/over 6000 chars (INPUT); returns { approved: false } without throwing if the caller is not an agent in an eligible browser chat, the input contains redacted secrets, or the owner declines/aborts.\nKeywords: approve browser action, confirm website submit, ask permission. Example requests: "Ask me to approve posting this comment on the webpage"; "Confirm before submitting this web form".',
    input: z.strictObject({ url: z.url({ protocol: /^https?$/u }).refine((value) => {
      const url = new URL(value);
      return !url.username && !url.password;
    }), action: z.string().trim().min(1).max(6000) }),
    output: z.strictObject({ approved: z.boolean() }), risk: 'local-reversible',
    apply: async (input, caller) => {
      if (caller.actor !== 'agent' || !caller.chatScope?.browserChat) return { approved: false };
      const { browserControl } = caller.chatScope;
      const eligible = evalBrowser ? new URL(input.url).origin === evalBrowser.ainsep?.origin
        : interactiveReviewPaths.has(browserControl ?? '') && !caller.chatScope.browserAccess;
      if (!eligible) return { approved: false };
      const approved = await reviewBrowserAction({
        descriptor: { id: 'action.reviewBrowser', metadata: {
          title: 'Browser action', summary: 'Review the destination and what will change.', actionVerb: 'Approve action',
        } },
        input, detailsAreComplete: true, details: [{ label: 'Destination', value: input.url }, { label: 'Action', value: input.action }],
      }, caller, caller.chatScope.approveInChat);
      return { approved };
    },
  }));
}

function refusedWhileWaiting(error: unknown) {
  if (error instanceof CommandRefusal && error.code === 'BUSY') return false;
  throw error;
}

// The Chrome companion requests sharing from its own toolbar, outside a chat turn.
export function approveShare({ dialog, window, focus, approveActive }: {
  dialog: Pick<Dialog, 'showMessageBox'>; window: () => BrowserWindow | undefined; focus: () => void; approveActive: ActiveChatApproval;
}) {
  return async ({ origin, signal: lifetime }: { origin: string; signal: AbortSignal }) => {
    if (lifetime.aborted) return false;
    const signal = AbortSignal.any([lifetime, AbortSignal.timeout(approvalLifetimeMs)]);
    const summary = 'The AI can read the page and perform supported actions in this tab. Use Stop in Chrome to revoke access.';
    const approval = approveActive({
      signal, descriptor: { id: 'browser.shareTab', metadata: {
        title: 'Share Chrome tab', summary, actionVerb: 'Allow this tab',
      } },
      details: [{ label: 'Website', value: origin }],
    });
    if (approval) {
      focus();
      // Chrome only needs yes or no. A request that could not be asked, such as behind another card, shares nothing.
      return await approval.catch(refusedWhileWaiting) && !signal.aborted;
    }
    const parent = window();
    if (!parent || parent.isDestroyed()) return false;
    focus();
    const { response } = await dialog.showMessageBox(parent, {
      type: 'question', title: 'Share Chrome tab', message: 'Let AI assist in this Chrome tab?',
      detail: `${origin}\n\n${summary}`,
      buttons: ['Cancel', 'Allow this tab'], defaultId: 0, cancelId: 0, signal,
    });
    return response === 1 && !signal.aborted;
  };
}

function tools({ commands, validateInput, selection, scopeOf, availableFor, registry, playwright, playwrightEnabled }: Pick<BrowserModule, 'commands' | 'validateInput'> & {
  selection: ReturnType<typeof bindBrowserSelection>; scopeOf: BrowserScope; availableFor: (chatId: string) => boolean; registry: BrowserRegistry;
  playwright?: PlaywrightBrowser; playwrightEnabled(): boolean;
}): ToolRegistration[] {
  const unavailable = () => new ToolInputError({ message: 'The browser selected for this chat turn is unavailable.' });
  const eligible = ({ runId }: { runId: string }) => {
    const scope = scopeOf({ runId });
    if (scope?.browserControl === 'codex-browser' && scope.libraryChatId && availableFor(scope.libraryChatId)) return scope;
    if (scope?.browserControl === 'playwright' && playwright && playwrightEnabled()) return scope;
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
        if (actor !== 'agent' || !tool) throw unavailable();
        const runId = tool.context.run.id;
        const scope = eligible({ runId });
        if (!scope) throw unavailable();
        if (!permitsBackgroundTab(scope.browserAccess, operation)) {
          throw new ToolInputError({ message: 'This run has read-only browser access. The owner can change Browser access before starting a new run.' });
        }
        if (JSON.stringify(redactData(input)) !== JSON.stringify(input)) throw new ToolInputError({ message: 'Enter credentials and other secrets directly in your browser.' });
        const step = { input, chatId: scope.libraryChatId ?? runId, signal: tool.context.signal,
          report: tool.options?.onApprovalStateChange, approveSubmission: submissionReview(caller, scope.approveInChat, scope.browserAccess === 'full') };
        const result = scope.browserControl === 'playwright' && playwright
          ? await playwright.run(runId, operation, step) : await selection.execute(operation, step, { ...caller, chatScope: scope });
        return z.json().parse(redactData(result));
      },
    }));
    return {
      descriptor: { ...definition, id, timeoutMs: id === 'tab.wait_for' ? 135_000 : 125_000 },
      policy: { authorize: ({ principal, run }) => principal.id === 'desktop-operator' && eligible({ runId: run.id }) ? 'allow' : 'deny' },
      handler: async (context, options) => registry.invoke(id, context.input, { actor: 'agent', origin: 'ai-run', scope: eligible({ runId: context.run.id })?.libraryChatId ?? context.run.id,
        turn: context.run.id, signal: context.signal, tool: { context, options } }),
    };
  });
}

function builtInBrowser(bindPlaywrightBrowser: BrowserModule['bindPlaywrightBrowser'], unshareableOrigin: string | undefined, onError: PlaywrightPorts['onError']) {
  const executable = async () => {
    const configured = process.env['DIFM_CHROMIUM_PATH'];
    return (configured ? await builtInChromiumPath(configured) : undefined) ?? builtInChromiumPath();
  };
  const browser = bindPlaywrightBrowser({ unshareableOrigin, onError, launch: async () => {
    const executablePath = await executable();
    if (!executablePath) throw new Error('Do It For Me Chromium is not installed.');
    return launchChromium({ executablePath, headless: true, timeout: 15_000 });
  } });
  return { browser, available: async () => Boolean(await executable()) };
}

// Keep the desktop and its dispatch tests on the same modeled plugin entry point.
export async function loadBrowserModule(bundledDir: string): Promise<BrowserModule> {
  const root = path.join(bundledDir, plugin.id);
  return import(pathToFileURL(path.join(root, 'bridge.mjs')).href);
}

export function bindScheduledChrome({ scheduledChrome: scopeChrome, chromeArgs }: BrowserModule, allowed: () => boolean, report?: ChatFailureReporter) {
  return async (options: Omit<Parameters<typeof prepareChrome>[0], 'enabled' | 'scopeChrome' | 'chromeArgs'>) => {
    try {
      return await prepareChrome({ ...options, enabled: allowed, scopeChrome, chromeArgs });
    } catch (error) {
      // The caller can still select Playwright. Keep the original failure in desktop diagnostics.
      report?.({ operation: 'browser.scheduled_chrome', error });
      return undefined;
    }
  };
}

export async function startBrowserCompanion({ userData, platform, packages, dialog, window, focus, logger, unshareableOrigin, modes, evalBrowser, report, approveActive }: {
  report?: ChatFailureReporter; approveActive: ActiveChatApproval; userData: string; platform: NodeJS.Platform; packages: PluginPackages; unshareableOrigin?: string; modes: ActionModes; evalBrowser?: EvalBrowser;
  dialog: Pick<Dialog, 'showMessageBox'>; window: () => BrowserWindow | undefined; focus: () => void; logger: Pick<Console, 'error'>;
}) {
  const bundled = () => {
    const installed = packages.find(plugin);
    return installed?.bundled === true && installed.enabled;
  };
  const browserModule = await loadBrowserModule(packages.bundledDir);
  const { commands, validateInput, openSharedBrowser, bindPlaywrightBrowser } = browserModule;
  const reportPlaywright = (error: unknown) => logger.error('[difm] Built-in browser stopped', redactError(error));
  const playwright = evalBrowser ? undefined : builtInBrowser(bindPlaywrightBrowser, unshareableOrigin, reportPlaywright);
  const playwrightAvailable = async () => bundled() && (await playwright?.available()) === true;
  const sharedEnabled = () => bundled() && modes.store.enabled('browser-tab');
  const share = approveShare({ dialog, window, focus, approveActive });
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
  const scheduledChrome = bindScheduledChrome(browserModule, () => bundled() && modes.store.chromeIntegration('claude') && !evalBrowser, report);
  return { enabled, availableFor, scheduledChrome, playwrightAvailable, closeTurn: (runId: string) => playwright?.browser.closeTurn(runId).catch(reportPlaywright),
    chromeIntegration: modes.store.chromeIntegration,
    guidance: () => {
      const installed = packages.find(plugin);
      if (evalBrowser) return '';
      return installed?.bundled ? installed.contributions?.desktopGuidance ?? '' : '';
    },
    loginTarget: selection.loginTarget, stop: selection.stop, pluginChanged: () => {
    if (!sharedEnabled()) selection.stop();
    if (!bundled()) void playwright?.browser.close().catch(reportPlaywright);
  }, close: async () => { await Promise.all([shared?.close(), playwright?.browser.close()]); },
    tools: ({ scopeOf, registry }: { scopeOf: BrowserScope; registry: BrowserRegistry }) => {
      registerBrowserReview(registry, evalBrowser);
      return evalBrowser ? [] : tools({ commands, validateInput, selection, availableFor, scopeOf, registry,
        playwright: playwright?.browser, playwrightEnabled: bundled });
    } };
}

export type BrowserCompanion = Awaited<ReturnType<typeof startBrowserCompanion>>;
