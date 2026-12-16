import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { CalendarRefusal } from '@difm/contracts/calendar';
import type { PhoneScope } from '@difm/contracts';
import { registerScheduleCatalog } from '@difm/tasks/tools';
import {
  buildAutoPluginTools, buildExternalMcpTools, buildLearnedSkillTool, buildWebTools,
  describeLearnedSkills, pluginDiscoveryGuidance, registerLearnedSkillList, registerPluginCatalog,
  registerPluginInvocationCommands,
} from '@difm/extensions/tools';
import { mountCalendar } from '../../../../../plugins/agent/difm-calendar/src/adapters/index.mts';
import { bindDesktopTurnPolicy, type DesktopRunScope } from '../desktop-agent-turn-policy.ts';
import { sqliteClient } from '../sqlite-client.ts';
import { listCommandAvailability } from './mcp.ts';
import { command, type CommandCaller } from './service.ts';

const noop = () => {};

async function seededRegistry(test: TestContext) {
  const registry = new CommandRegistry<CommandCaller>({
    newId: randomUUID, now: Date.now, log: noop, approve: async () => assert.fail('Unexpected approval'),
  });
  const db = new DatabaseSync(':memory:');
  test.after(() => db.close());
  await mountCalendar({
    db, registry, command, client: sqliteClient({ db, file: ':memory:' }),
    refuse: (code) => new CalendarRefusal(code), stale: () => new Error('stale'),
    local: { tasks: () => [], schedules: () => [], recurrence: () => assert.fail('Unexpected schedule'), report: noop },
    trash: { register: noop, move: noop, idFor: () => undefined, restore: () => ({ completed: [] }) },
    changed: noop, show: noop,
  });
  registerPluginCatalog({
    registry, packages: { list: () => [], catalog: { search: () => [] }, ready: Promise.resolve(), listRecords: () => [] } as never,
    mcp: {} as never, changed: noop, setup: async () => new Map(),
  });
  registerPluginInvocationCommands({
    registry, packages: {} as never, call: {} as never, credentials: {} as never, scoped: {} as never, canWrite: () => true,
  });
  for (const tool of buildExternalMcpTools({ mcp: {} as never, host: {} as never })) registry.register(tool);
  for (const tool of buildWebTools({
    read: async ({ url }) => ({ url, finalUrl: url, canonicalUrl: url, observedAt: '2026-12-14T00:00:00Z', contentType: 'text/plain', text: 'Example' }),
    active: () => true, log: noop,
  })) registry.register(tool);
  registerScheduleCatalog({ pause: noop, pin: noop, retryDelivery: noop, proposals: { dismiss: noop } } as never,
    { registry, navigate: noop, watchTrashPreview: () => ({ title: 'Watch', detail: 'A watch is moved to Trash.', confirmLabel: 'Move to Trash' }) });
  const auto = {
    loadRegistration: { descriptor: { id: 'plugin.load', description: 'Load a plugin.', inputSchema: {} }, handler: async () => ({}) },
    list: async () => [], rank: () => [],
  } as never;
  for (const tool of buildAutoPluginTools({ auto, scopeOf: () => null })) registry.register(tool);
  const skills = {
    list: () => [{ key: 'learned:weekly-review', name: 'Weekly review', version: 1, archived: false }],
    head: () => undefined, read: () => '', usage: { used: noop },
  } as never;
  registerLearnedSkillList(registry, skills);
  registry.register(buildLearnedSkillTool({ skills }));
  return registry;
}

const phoneScope = {
  id: 'phone-run', signal: new AbortController().signal, check: noop,
  recordActivity: noop, confirmReview: async () => ({ confirmed: true }),
} as unknown as PhoneScope;

function scopes(): Record<'scheduled' | 'channel' | 'phone', DesktopRunScope> {
  const base = {
    externalWritesAllowed: false, libraryChatId: 'background-test', approveInChat: async () => false,
    liveDocument: async () => { throw new Error('No live document needed'); },
  };
  return {
    scheduled: { ...base, scheduled: true, toolProfile: 'full', browserAccess: 'none' },
    channel: { ...base, channelMessage: true, toolProfile: 'full' },
    phone: { ...base, phone: phoneScope, toolProfile: 'phone' },
  };
}

const calendarReads = ['calendar.read', 'calendar.today', 'calendar.range', 'calendar.refresh', 'calendar.context'];

function mentions(text: string, id: string) {
  const pattern = id.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  return new RegExp(`(?<![\\w.-])${pattern}(?![\\w.-])`, 'u').test(text);
}

type Table = Map<string, { rows: Map<string, boolean>; overlay: string }>;

async function availabilityFor(registry: CommandRegistry<CommandCaller>, policy: ReturnType<typeof bindDesktopTurnPolicy>, scope: DesktopRunScope) {
  const plan = await policy.plan({
    input: { agentId: 'codex', prompt: 'What is on my calendar today?' }, scope, workDir: '.', signals: null,
  } as Parameters<typeof policy.plan>[0]);
  const rows = new Map(listCommandAvailability(registry, scope).map(({ name: id, available }) => [id, available]));
  rows.set('read_tool_result', (plan.runOptions?.allowedTools ?? []).includes('mcp__jini__read_tool_result'));
  return { rows, overlay: plan.runOptions?.systemPromptOverlay ?? plan.prompt };
}

async function availabilityTable(registry: CommandRegistry<CommandCaller>, policy: ReturnType<typeof bindDesktopTurnPolicy>) {
  const table: Table = new Map();
  for (const [name, scope] of Object.entries(scopes())) table.set(name, await availabilityFor(registry, policy, scope));
  return table;
}

function expectationFailures(table: Table) {
  const failures: string[] = [];
  const expect = (name: string, id: string, expected: boolean) => {
    const actual = table.get(name)?.rows.get(id);
    if (actual !== expected) failures.push(`${name}: ${id} expected ${expected}, got ${actual}`);
  };
  for (const name of ['scheduled', 'channel']) {
    for (const id of ['plugin.callRead', 'plugin.control', 'integration.call', 'web.fetch', 'plugin.list', 'read_tool_result', ...calendarReads]) {
      expect(name, id, true);
    }
    expect(name, 'calendar.create', false);
  }
  for (const id of ['plugin.callRead', 'plugin.control', 'integration.call', 'web.fetch', 'plugin.list', 'read_tool_result']) {
    expect('phone', id, true);
  }
  for (const id of calendarReads) expect('phone', id, false);
  return failures;
}

function guidanceFailures(table: Table, candidates: readonly string[]) {
  const failures: string[] = [];
  for (const [name, { rows, overlay }] of table) {
    for (const id of candidates) {
      if (mentions(overlay, id) && !rows.get(id)) failures.push(`${name}: guidance names unavailable ${id}`);
    }
  }
  return failures;
}

test('scheduled, channel and phone scopes admit only the commands their guidance names', async (test) => {
  const registry = await seededRegistry(test);
  const policy = bindDesktopTurnPolicy({ readPath: () => undefined, taskTurnPlan: () => { throw new Error('Not a task turn'); },
    pluginGuidance: () => pluginDiscoveryGuidance + describeLearnedSkills({
      skills: { list: () => [{ key: 'learned:weekly-review', name: 'Weekly review', version: 1, archived: false }] } as never,
    }) });
  const table = await availabilityTable(registry, policy);
  const candidates = [...registry.list().map(({ id }) => id), 'read_tool_result', 'notification.test'];
  assert.deepEqual([...expectationFailures(table), ...guidanceFailures(table, candidates)], []);
});
