import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { DesktopRegistry } from '../commands/service.ts';
import { command } from '../commands/service.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import { bindMcpConnection } from '../external-mcp-connection.ts';
import { ainsepStatusInput, ainsepStatusOutput, type AinsepStatus } from '../../contracts/ainsep-browser.ts';

export type AinsepLaunch = { command: string; args: [string, 'mcp'] };
type EvalAinsep = AinsepLaunch & { bridgeVersion: number; origin: string; calendar: boolean };
export type EvalBrowser = { origin?: string; ainsep?: EvalAinsep };
// The isolated browser eval can operate on synthetic app records, not on
// general integrations, credentials, native apps, or alternate web tools.
const fixtureCommands = new Set([
  'action.reviewBrowser', 'browser.ainsep_status', 'chat.pendingApproval', 'get_page_context',
  'library.search', 'library.get', 'library.text', 'files.search', 'files.open', 'files.read',
  'note.list', 'note.get', 'note.create', 'note.update', 'note.append',
  'doc.list', 'doc.create', 'doc.open', 'doc.read', 'doc.insert', 'doc.save',
  'sheet.list', 'sheet.create', 'sheet.open', 'sheet.read_range', 'sheet.set_range', 'sheet.add_rows',
  'task.list', 'task.types', 'task.get', 'task.create',
]);
const fixtureCalendarCommands = new Set(['calendar.context', 'calendar.range', 'calendar.read', 'calendar.create']);
export function allowFixtureCommand(fixture: EvalAinsep, id: string) {
  return fixtureCommands.has(id) || (fixture.calendar && fixtureCalendarCommands.has(id));
}

type Companion = {
  readCompanion: () => Promise<{ installed: boolean; bridgeVersion: number | null; launch?: AinsepLaunch }>;
  installUrl: string;
  minimumBridge: number;
};
type RunConfig = {
  claudeConfig: (content: string, launch: AinsepLaunch) => string;
  addClaudeServer: (file: string, launch: AinsepLaunch) => Promise<void>;
  addCodexServer: (directory: string, launch: AinsepLaunch) => Promise<void>;
  stageAgyWorkspace: (input: { cwd: string; launch?: AinsepLaunch; bridge: { url: string; token: string } }) =>
    Promise<{ directory: string; cleanup: () => Promise<void> }>;
};
const id = 'ainsep';

function browserNames(result: unknown): NonNullable<AinsepStatus['browsers']> | null {
  if (!result || typeof result !== 'object' || !('browsers' in result) || !Array.isArray(result.browsers)) return null;
  const known = ['chrome', 'chromium', 'chrome-for-testing', 'firefox'] as const;
  return known.filter((name) => (result.browsers as unknown[]).some((item) =>
    item && typeof item === 'object' && 'browser' in item && item.browser === name));
}

async function liveBrowsers(connect: ReturnType<typeof bindMcpConnection>, launch: AinsepLaunch, signal?: AbortSignal) {
  const session = await connect({ id: 'ainsep-browser', config: { transport: 'stdio', label: 'AINSEP', ...launch } });
  try {
    const deadline = AbortSignal.timeout(3_000);
    const result = await session.callTool({ name: 'list_connected_browsers', arguments: {} },
      { signal: signal ? AbortSignal.any([signal, deadline]) : deadline });
    return result.isError ? null : browserNames(result.structuredContent);
  } finally {
    await session.close({});
  }
}

export function bindAinsep({ packages, registry, appVersion, disabled = false, fixture }: { packages: PluginPackages; registry: DesktopRegistry; appVersion: string; disabled?: boolean; fixture?: EvalAinsep }) {
  const root = path.join(packages.bundledDir, id);
  const moduleUrl = (file: string) => pathToFileURL(path.join(root, file)).href;
  const companion = () => import(moduleUrl('companion.mjs')) as Promise<Companion>;
  const runConfig = () => import(moduleUrl('run-config.mjs')) as Promise<RunConfig>;
  const enabled = () => {
    if (disabled) return false;
    const plugin = packages.find({ id });
    return plugin?.bundled === true && plugin.enabled;
  };
  const connect = bindMcpConnection({ appVersion });
  // A fixture never resolves the normal companion discovery file, even on failure.
  const discovery = async () => fixture ? { installed: true, bridgeVersion: fixture.bridgeVersion,
    launch: { command: fixture.command, args: fixture.args } } : (await companion()).readCompanion();
  const status = async (signal?: AbortSignal): Promise<AinsepStatus> => {
    if (disabled) return { installed: false, enabled: false, bridgeVersion: null, compatible: false, browsers: null, installUrl: 'https://github.com/AINSEP/ainsep-in-browsers' };
    const { installUrl, minimumBridge } = await companion();
    const { installed, bridgeVersion, launch } = await discovery();
    const active = enabled();
    return { installed, enabled: active, bridgeVersion, compatible: bridgeVersion !== null && bridgeVersion >= minimumBridge,
      browsers: active && launch ? await liveBrowsers(connect, launch, signal).catch(() => null) : null, installUrl };
  };
  registry.register(command({
    id: 'browser.ainsep_status', input: ainsepStatusInput, output: ainsepStatusOutput, risk: 'read',
    description: 'Check AINSEP installation, bridge compatibility and live connected browsers in Settings. Returns the Chrome and Firefox installation guide URL. An empty browser list means none are connected. A null list means live connections could not be checked.',
    apply: (_input, caller) => status(caller.signal),
  }));
  return { status, runConfig, launch: async () => enabled() ? (await discovery()).launch : undefined };
}

export type Ainsep = ReturnType<typeof bindAinsep>;
