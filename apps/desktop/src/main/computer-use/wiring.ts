import { registerDriverCommand } from './driver-command.ts';
import type { ActiveChatApproval } from '@difm/contracts';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { CommandRefusal, jsonOutput } from '@difm/commands';
import { z } from 'zod';
import { createSqliteComputerAudit, createSqliteComputerSettings } from '@jini-ai/computer-use/sqlite';
import { computerUseChannels, type ComputerProviderApp, type ComputerUseCapabilities, type ComputerUseDriver, type ComputerUseProviderOption, type ComputerUseState } from '../../contracts/computer-use.ts';
import type { LoginFill, LoginTarget } from '../../contracts/logins.ts';
import { PLUGIN_CHANNELS } from '../../contracts/plugins.ts';
import {
  pluginIdleMs, openComputerMcp, appSummary, bindComputerCall, type ComputerControls,
  type ComputerSession, mayGrantComputerApp, computerCommandId, computerToolEntries, computerTools, type ComputerTool,
} from '../composition/bridges/extensions-adapters.ts';
import { createComputerRunLock } from './run-lock.ts';
import { namesNoDeletion, protectDeletionScreen } from './deletion-screens.ts';
import { command, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
import type { ActionModes } from '../action-modes/wiring.ts';
import type { PluginPackages } from '../composition/bridges/extensions-adapters.ts';

type ProviderEntry = ComputerUseProviderOption & {
  capabilities: ComputerUseCapabilities;
  create(ports: { env: NodeJS.ProcessEnv; command?: string }): ComputerUseDriver;
};
const request = z.discriminatedUnion('type', [
  z.strictObject({ type: z.enum(['state', 'apps', 'stop', 'audit']) }),
  z.strictObject({ type: z.literal('provider'), provider: z.string().min(1).max(80) }),
  z.strictObject({ type: z.literal('start'), apps: z.array(z.string().min(1).max(128)).min(1).max(12) }),
]);

type ProviderModule = {
  providers: ProviderEntry[];
  driverEnv: (env: NodeJS.ProcessEnv, path: string | undefined) => NodeJS.ProcessEnv;
  chooseProvider: (providers: ProviderEntry[], saved?: unknown) => ProviderEntry;
};

type SessionPorts = {
  enabled: () => boolean; providers: ProviderEntry[]; providerModule: Pick<ProviderModule, 'driverEnv' | 'chooseProvider'>; db: DatabaseSync; pluginId: string;
  controls?: ComputerControls; approveActive: ActiveChatApproval; changed: () => void; modes: ActionModes; env: NodeJS.ProcessEnv; readPath: () => Promise<string | undefined>;
};

class ComputerUseHost {
  readonly ports: SessionPorts;
  readonly audit: ReturnType<typeof createSqliteComputerAudit>;
  readonly call: ReturnType<typeof bindComputerCall>;
  readonly persist: (provider: string) => void;
  readonly runs = createComputerRunLock();
  session: ComputerSession | undefined;
  idle: ReturnType<typeof setTimeout> | undefined;
  operations = 0;
  fillingLogin = false;
  starting: AbortController | undefined;
  selected: ProviderEntry;
  appChoices = new Map<string, ComputerProviderApp>();
  notice: string | null = null;
  closed = false;

  constructor(ports: SessionPorts) {
    this.ports = ports;
    const { db, pluginId, providers, controls, changed } = ports;
    this.audit = createSqliteComputerAudit(db);
    const settings = createSqliteComputerSettings(db, pluginId);
    this.selected = ports.providerModule.chooseProvider(providers, settings.load());
    this.persist = (provider) => { settings.save(provider); };
    this.call = bindComputerCall({ sessionOf: () => this.session, assertEnabled: () => this.assertEnabled(),
      stop: (message) => this.stop(message), audit: this.audit, controls, changed });
  }

  get enabled() { return !this.closed && this.ports.enabled(); }

  assertEnabled() {
    if (this.fillingLogin) throw new Error('A private website sign-in is in progress.');
    if (!this.enabled) throw new Error('Enable the bundled computer-use plugin.');
  }

  stop(message: string) {
    clearTimeout(this.idle);
    this.starting?.abort();
    this.starting = undefined;
    const former = this.session;
    this.session = undefined;
    this.runs.reset();
    if (former) {
      former.controller.abort();
      former.provider.close();
      former.closeBanner?.();
    }
    this.notice = message;
    this.ports.modes.publishActive('computer');
    this.ports.changed();
  }

  armIdleStop() {
    clearTimeout(this.idle);
    if (this.session && !this.operations && !this.fillingLogin) {
      this.idle = setTimeout(() => this.stop('Computer control stopped after five idle minutes.'), pluginIdleMs);
      this.idle.unref();
    }
  }

  async provider(entry: ProviderEntry) {
    const driver = entry.create({ env: this.ports.providerModule.driverEnv(this.ports.env, await this.ports.readPath()), command: this.ports.modes.runtimes.driver() });
    // Keep sign-in screens human-only when Jini permits ordinary button clicks.
    return { ...driver, snapshot: async (...args: Parameters<ComputerUseDriver['snapshot']>) => {
      const snapshot = await driver.snapshot(...args);
      return protectDeletionScreen({ ...snapshot, elements: snapshot.elements.map((element) =>
        /\b(?:sign[ -]?in|log[ -]?in)\b/iu.test([element.label, element.description].join(' ').normalize('NFKC'))
          ? { ...element, protected: true } : element) });
    } };
  }

  async listApps() {
    this.assertEnabled();
    if (!this.ports.controls || !this.selected.implemented || this.session || this.starting) throw new Error('Desktop app selection is unavailable.');
    const providerOption = this.selected;
    const provider = await this.provider(providerOption);
    try {
      const apps = (await provider.listApps(AbortSignal.timeout(8000))).filter((app) => mayGrantComputerApp(app) && namesNoDeletion(app)).slice(0, 150);
      if (providerOption !== this.selected || !this.enabled || this.session || this.starting) throw new Error('Computer Use settings changed. Refresh the app list.');
      this.appChoices = new Map(apps.map((app) => [app.id, app]));
      return apps.map(appSummary);
    } finally { provider.close(); }
  }

  prepareStart(apps: string[]) {
    this.assertEnabled();
    const { controls } = this.ports;
    if (!controls || !this.selected.implemented || this.session || this.starting) throw new Error('Computer control is unavailable or already active.');
    if (new Set(apps).size !== apps.length || apps.some((id) => !this.appChoices.has(id))) throw new Error('Refresh the app list and select apps to grant.');
    return controls;
  }

  async start(apps: string[]) {
    const controls = this.prepareStart(apps);
    const controller = new AbortController();
    this.starting = controller;
    let provider: ComputerUseDriver | undefined;
    let dispose: (() => void) | undefined;
    try {
      provider = await this.provider(this.selected);
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
      const grants = await this.confirmGrants(provider, apps, signal);
      signal.throwIfAborted();
      dispose = await controls.show({ stop: () => this.stop('Computer control stopped.') });
      signal.throwIfAborted();
      this.assertEnabled();
      this.notice = null;
      for (const app of grants.values()) this.ports.modes.permit('computer', app.name, true);
      this.session = { controller, provider, closeBanner: dispose, apps: grants, snapshots: new Map() };
      this.appChoices.clear();
      this.armIdleStop();
      this.ports.modes.publishActive('computer', 'active');
      this.ports.changed();
    } catch (error) {
      provider?.close();
      dispose?.();
      throw error;
    } finally { if (this.starting === controller) this.starting = undefined; }
  }

  async confirmGrants(provider: ComputerUseDriver, apps: string[], signal: AbortSignal) {
    const available = new Map((await provider.listApps(signal)).filter((app) => mayGrantComputerApp(app) && namesNoDeletion(app)).map((app) => [app.id, app]));
    return new Map(apps.map((id) => {
      const app = available.get(id);
      if (!app || app.identity !== this.appChoices.get(id)?.identity) throw new Error('A selected app changed. Refresh the app list.');
      return [id, app] as const;
    }));
  }

  configure(id: string) {
    this.assertEnabled();
    const next = this.ports.providers.find((provider) => provider.id === id);
    if (!next) throw new Error('Unknown computer-use provider.');
    if (next === this.selected) return;
    this.persist(next.id);
    this.selected = next;
    this.appChoices.clear();
    this.stop('Computer-use provider changed.');
  }

  setupIssue() {
    if (!this.ports.controls) return 'Use the desktop app to set up computer control.';
    if (!this.ports.modes.store.enabled('computer')) return 'Turn on computer control in Action Modes.';
    if (!this.selected.implemented) return 'Select a working provider in Computer Use settings.';
    if (this.session) return;
    return process.platform === 'darwin'
      ? 'Allow Cua Driver in Accessibility and Screen Recording, then start a session in Computer Use settings.'
      : 'Start a session and choose the allowed apps in Computer Use settings.';
  }

  state(mcpConfig: string | null): ComputerUseState {
    return {
      enabled: this.enabled, native: Boolean(this.ports.controls), active: Boolean(this.session), provider: this.selected.id,
      providers: this.ports.providers.map(({ id, label, implemented }) => ({ id, label, implemented })),
      grants: [...(this.session?.apps.values() ?? [])].map(appSummary), notice: this.notice,
      mcpConfig: this.enabled ? mcpConfig : null, hotkey: this.ports.controls?.hotkey ?? null,
    };
  }

  async loginTarget(target: NonNullable<LoginFill['computer']>, _chatId: string, signal: AbortSignal): Promise<LoginTarget | undefined> {
    const session = this.session;
    if (!this.enabled || !session?.apps.has(target.app) || this.operations || this.fillingLogin) return;
    const destination = await session.provider.loginTarget?.(target, AbortSignal.any([session.controller.signal, signal]));
    if (!destination) return;
    return { origin: destination.origin, fill: async (credentials, lifetime) => {
      if (this.session !== session || !this.enabled || this.operations || this.fillingLogin) return { status: 'unavailable' };
      this.fillingLogin = true;
      this.armIdleStop();
      try { return await destination.fill(credentials, AbortSignal.any([session.controller.signal, lifetime])); }
      finally {
        this.fillingLogin = false;
        if (this.session === session) this.stop('Website login entry finished. Continue in the browser.');
      }
    } };
  }

  // Without a session the action fails anyway, and must not keep another run waiting.
  hold(caller?: CommandCaller) {
    if (this.session) this.runs.claim(caller?.actor === 'agent' ? caller.turn : undefined);
  }

  async run(operation: ComputerTool, input: unknown, signal: AbortSignal, caller?: CommandCaller) {
    if (operation !== 'capabilities') {
      this.hold(caller);
      const app = computerTools.list_windows.input.safeParse({ app: (input as { app?: unknown } | null)?.app });
      const granted = app.success ? this.session?.apps.get(app.data.app) : undefined;
      const ask = clipboardReview(caller, this.ports.approveActive);
      const execute = async () => {
        this.operations++;
        this.armIdleStop();
        try { return await this.call(operation, input, signal, ask); }
        finally { this.operations--; this.armIdleStop(); }
      };
      if (!granted || !caller || caller.actor !== 'agent') return execute();
      return this.ports.modes.router.perform({ mode: 'computer', target: granted.name, existingGrant: true,
        operation: computerCommandId(operation), caller }, execute);
    }
    this.assertEnabled();
    computerTools.capabilities.input.parse(input);
    return { provider: this.selected.id, native: Boolean(this.ports.controls), active: Boolean(this.session),
      capabilities: this.session?.provider.capabilities ?? this.selected.capabilities, manualOnly: ['drag', 'propose_handoff'] };
  }
}

function clipboardReview(caller: CommandCaller | undefined, approveActive: ActiveChatApproval): ActiveChatApproval {
  const scope = caller?.chatScope;
  if (scope?.approveInChat) return scope.approveInChat;
  if (scope?.libraryChatId) return async () => false;
  if (caller?.actor !== 'agent') return approveActive;
  return (proposal) => approveActive(proposal, caller.turn);
}

// Starting control and granting apps stay owner-only in Agent Plugins; stopping and reading the audit are open to chat.
function registerControlCommands({ registry, host }: { registry: DesktopRegistry; host: ComputerUseHost }) {
  registry.register(command({
    id: 'computer.stop', description: 'Stop the active computer-control session and revoke all granted desktop app permissions.\nUse when: the user asks to stop, pause, or turn off active desktop/computer control immediately.\nDon\'t use when: checking past computer-control actions — use computer.audit instead; checking whether a session is active or what capabilities exist — use computer.capabilities instead.\nArguments: none; pass an empty object {}.\nReturns: object with active (boolean, false once stopped).\nSide effects: aborts any in-progress computer-control provider operations, closes the provider and desktop status banner, clears active app grants, and notifies Action Modes and Plugins UI; does NOT uninstall the provider or delete audit history.\nFails when: unexpected fields are supplied (INPUT) or an undo is in progress (BUSY).\nKeywords: stop computer control, revoke desktop access, end screen control. Example requests: "Stop controlling my computer right now"; "End the desktop automation session".', risk: 'local-reversible',
    input: z.strictObject({}), output: z.object({ active: z.boolean() }),
    apply: () => { host.stop('Computer control stopped.'); return { active: Boolean(host.session) }; },
  }));
  registry.register(command({
    id: 'computer.audit', description: 'List recent computer-control actions with timestamp, operation, target app, status, and capture flag.\nUse when: auditing what desktop apps were accessed or what computer-use actions ran recently.\nDon\'t use when: reviewing general workspace command history — use activity.list instead; stopping an active session — use computer.stop instead.\nArguments: none; pass an empty object {}.\nReturns: array of objects with at (epoch ms), operation (string), app (string), status (string), and captured (boolean indicating whether a thumbnail exists; thumbnails themselves are omitted).\nSide effects: none (read-only); does NOT start, stop, or modify computer-control sessions.\nFails when: unexpected fields are supplied (INPUT).\nKeywords: computer control log, desktop action history, automation audit. Example requests: "What did computer control click just now?"; "Show me the desktop automation log".', risk: 'read',
    input: z.strictObject({}), output: z.array(z.object({ at: z.number(), operation: z.string(), app: z.string(), status: z.string(), captured: z.boolean() })),
    apply: () => host.audit.recent().map(({ at, operation, app, status, thumbnail }) => ({ at, operation, app, status, captured: Boolean(thumbnail) })),
  }));
}

// Reading what is set up grants nothing. The driver's MCP config stays out: it carries the local endpoint token.
function registerControlReads({ registry, host }: { registry: DesktopRegistry; host: ComputerUseHost }) {
  registry.register(command({
    id: 'computer.state', risk: 'read', input: z.strictObject({}), output: jsonOutput,
    description: 'Read the computer-control settings and state: whether it is enabled, the selected driver and the other drivers, granted apps, any stop notice and the stop hotkey.\nUse when: the user asks whether computer control is on, which driver is selected, or which apps are granted.\nDon\'t use when: checking what the active driver can do — use computer.capabilities; listing recent actions — use computer.audit.\nArguments: none.\nReturns: { enabled, native, active, provider, providers, grants, notice, hotkey }.\nSide effects: none.\nFails when: the command is disabled.\nKeywords: computer control status, driver, granted apps. Examples: "Is computer control turned on?"; "Which computer-control driver is selected?".',
    apply: () => { const { mcpConfig: _secret, ...state } = host.state(null); return state; },
  }));
  registry.register(command({
    id: 'computer.available_apps', risk: 'read', input: z.strictObject({}), output: jsonOutput,
    description: 'List the desktop apps the user can choose to grant for computer control. Listing grants nothing; the user starts a session in Computer Use settings.\nUse when: the user asks which apps could be granted or whether a particular app can be controlled.\nDon\'t use when: working inside an active session — use computer.list_apps for the granted apps.\nArguments: none.\nReturns: array of { id, name }.\nSide effects: asks the selected driver for the running apps.\nFails when: code UNAVAILABLE if computer control is off, not set up, or a session is already active.\nKeywords: which apps can be granted, app picker, grantable apps. Examples: "Which apps can I let you control?"; "Can you be granted access to my editor?".',
    apply: () => {
      if (!host.enabled || !host.state(null).native || host.session) {
        throw new CommandRefusal('UNAVAILABLE', host.setupIssue() ?? 'Stop the active computer-control session first.');
      }
      return host.listApps();
    },
  }));
}

function registerComputerTools({ registry, ipcMain, assertSender, host, config }: {
  registry: DesktopRegistry; ipcMain: Pick<IpcMain, 'handle'>;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void; host: ComputerUseHost; config: () => Promise<string | null>;
}) {
  for (const [operation, tool] of computerToolEntries) {
    registry.register(command({
      id: computerCommandId(operation), description: tool.description, risk: tool.read ? 'read' : 'bulk',
      input: tool.input, output: z.unknown(), apply: (input, caller) => host.run(operation, input, caller.signal ?? AbortSignal.timeout(65_000), caller),
    }));
  }
  registerControlCommands({ registry, host });
  registerControlReads({ registry, host });
  registerDriverCommand(registry, host);
  ipcMain.handle(computerUseChannels.request, async (event, raw: unknown) => {
    assertSender({ event });
    const input = request.parse(raw);
    switch (input.type) {
      case 'audit': return host.audit.recent();
      case 'apps': return host.listApps();
      case 'provider': host.configure(input.provider); break;
      case 'start': await host.start(input.apps); break;
      case 'stop': host.stop('Computer control stopped.'); break;
    }
    return host.state(await config());
  });
}

export async function wireComputerUse({ db, packages, userData, registry, ipcMain, assertSender, publishChange, env, readPath, controls, modes, providerOverride, approveActive }: {
  db: DatabaseSync; packages: PluginPackages; userData: string; registry: DesktopRegistry; ipcMain: Pick<IpcMain, 'handle'>;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void; publishChange: (input: { channel: string }) => void;
  env: NodeJS.ProcessEnv; readPath: () => Promise<string | undefined>; controls?: ComputerControls; modes: ActionModes;
  providerOverride?: ComputerUseDriver; approveActive: ActiveChatApproval;
}) {
  const plugin = packages.listBundled().find(({ contributions }) => contributions?.computerUse);
  const declaration = plugin?.contributions?.computerUse;
  if (!plugin || !declaration) return { loginTarget: undefined, refresh: () => {}, stop: () => {}, granted: () => undefined, setupIssue: () => undefined, endRun: () => {}, close: async () => {} };
  const root = path.join(packages.bundledDir, plugin.id);
  const providerModule: ProviderModule = providerOverride ? {
    providers: [{ id: 'eval-computer', label: 'Eval computer', implemented: true, capabilities: providerOverride.capabilities, create: () => providerOverride }],
    chooseProvider: (providers) => providers[0]!,
    driverEnv: () => ({}), // The injected fixture provider ignores driver launch arguments.
  } : await import(pathToFileURL(path.join(root, declaration.adapter)).href) as ProviderModule;
  const { providers } = providerModule;
  const enabled = () => {
    const current = packages.find({ id: plugin.id });
    return modes.store.enabled('computer') && current?.enabled === true && current.bundled === true && current.digest === plugin.digest;
  };
  const host = new ComputerUseHost({ db, providers, providerModule, pluginId: plugin.id, controls, approveActive, env, readPath, enabled, modes,
    changed: () => { publishChange({ channel: computerUseChannels.changed }); publishChange({ channel: PLUGIN_CHANNELS.changed }); } });
  let endpoint: Promise<Awaited<ReturnType<typeof openComputerMcp>> | null> | undefined;
  const config = async () => {
    if (!controls || !host.enabled) return null;
    endpoint ??= openComputerMcp({ userData, script: path.join(root, declaration.mcp), run: host.run.bind(host) }).catch(() => {
      endpoint = undefined;
      return null;
    });
    return (await endpoint)?.config ?? null;
  };
  registerComputerTools({ registry, ipcMain, assertSender, host, config });
  return {
    loginTarget: host.loginTarget.bind(host),
    stop: () => host.stop('Computer control stopped.'),
    endRun: (runId: string) => host.runs.release(runId),
    setupIssue: () => host.setupIssue(),
    granted: (target?: string) => [...(host.session?.apps.values() ?? [])].find(({ id, name }) => !target || target === id || target === name)?.name,
    refresh: () => { if ((host.session || host.starting) && !host.enabled) host.stop('The computer-use plugin was disabled.'); },
    close: async () => {
      host.closed = true;
      host.stop('Computer control stopped.');
      await (await endpoint)?.close();
    },
  };
}
