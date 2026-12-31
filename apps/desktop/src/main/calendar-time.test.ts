import { calendarTurnRouting } from '../../../../plugins/agent/difm-calendar/src/tools/turn-guidance.mts';
import { collectTurnGuidance } from './composition/turn-guidance.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { it, type TestContext } from 'node:test';
import { CommandRegistry, type Operation } from '@difm/commands';
import { CalendarRefusal, type CalendarActions } from '@difm/contracts/calendar';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { z } from 'zod';
import { mountCalendar } from '../../../../plugins/agent/difm-calendar/src/adapters/index.mts';
import { CalendarSidePanel } from '../../../../plugins/agent/difm-calendar/src/react/side-panel.tsx';
import { bindCommandSurface } from './commands/mcp.ts';
import { command, type CommandCaller } from './commands/service.ts';
import { taskTurnPlan } from '@difm/tasks/tools';
import { createChatApprovalCards } from '@difm/chat/adapters';
import type { ApprovalProposal } from '@difm/contracts';
import { bindDesktopTurnPolicy } from './desktop-agent-turn-policy.ts';
import { registerBatchReview } from './desktop-chat-main.ts';
import { sqliteClient } from './sqlite-client.ts';

const zone = process.env.TZ === 'Europe/Berlin' ? 'Europe/Berlin' : 'America/Los_Angeles';
process.env.TZ = zone;
const berlin = zone === 'Europe/Berlin';
const day = berlin ? '2026-03-29' : '2026-03-08';
const tomorrow = berlin ? '2026-03-30' : '2026-03-09';
const gapStart = berlin ? '2026-03-29T00:30:00.000Z' : '2026-03-08T09:30:00.000Z';
const gapEnd = berlin ? '2026-03-29T01:30:00.000Z' : '2026-03-08T10:30:00.000Z';
const followingDay = berlin ? '2026-03-31' : '2026-03-10';
const afterGap = berlin ? '2026-03-29T02:30:00.000Z' : '2026-03-08T11:30:00.000Z';
const lastDay = berlin ? '2026-04-01' : '2026-03-11';
const range = { start: day + 'T00:00:00Z', end: lastDay + 'T12:00:00Z', timeZone: zone };

function commandHarness(approveInChat?: (proposal: ApprovalProposal) => Promise<boolean>) {
  const log: Operation[] = [];
  const registry = new CommandRegistry<CommandCaller>({
    newId: randomUUID, now: Date.now, log: (entry) => log.push(entry), approve: async () => assert.fail('Unexpected approval'),
  });
  const mount = bindCommandSurface({ registry, keywords: () => ({}), scopeOf: () => ({
    libraryChatId: 'calendar-test-chat', toolProfile: 'full', externalWritesAllowed: false,
    approveInChat,
    workspace: { page: 'dashboard', timeZone: zone },
  }) });
  const call = async (toolId: string, input: unknown = {}) => {
    const runId = 'calendar-test-turn';
    const result = await mount.executeTool({ runId, commit: (value, signal) => mount.bridge.handler({
      executionId: randomUUID(), principal: { id: 'desktop-operator', roles: ['owner'] },
      run: { id: runId }, input: value, signal: signal ?? new AbortController().signal,
    }) }, { name: 'execute_delegated_tool', input: { toolId, input } });
    if (result.isError) throw new Error(JSON.stringify(result));
    return JSON.parse(String(result.content)) as unknown;
  };
  return { registry, log, call };
}

async function calendarHarness(test: TestContext, approveInChat?: (proposal: ApprovalProposal) => Promise<boolean>) {
  const db = new DatabaseSync(':memory:');
  test.after(() => db.close());
  const { registry, call } = commandHarness(approveInChat);
  const noop = () => {};
  await mountCalendar({
    db, registry, command, client: sqliteClient({ db, file: ':memory:' }),
    refuse: (code) => new CalendarRefusal(code), stale: () => new Error('stale'),
    local: { tasks: () => [], schedules: () => [], recurrence: () => assert.fail('Unexpected schedule'), report: assert.fail },
    trash: { register: noop, move: noop, idFor: () => undefined, restore: () => ({ completed: [] }) },
    changed: noop, show: noop,
  });
  const create = async (input: Omit<CalendarActions['create'][0], 'end'> & { end?: string }) => call('calendar.create', input) as Promise<CalendarActions['create'][1]>;
  const move = async (input: CalendarActions['update'][0]) => call('calendar.update', input) as Promise<CalendarActions['update'][1]>;
  const verify = async (id: string, [start, end]: [string, string], detail: [string, string], allDay = false, eventZone = zone as string) => {
    const stored = db.prepare('SELECT start, end, all_day, time_zone FROM agent_plugin_calendar_events WHERE id=?').get(id);
    // Jini keeps a time zone only for timed events.
    assert.deepEqual({ ...stored }, { start, end, all_day: Number(allDay), time_zone: allDay ? null : eventZone });
    const data = await call('calendar.read', range) as CalendarActions['read'][1];
    const entry = data.entries.find((item) => item.id === 'event:' + id);
    assert.ok(entry, 'Stored event is returned by calendar.read');
    // The standalone tsx runner uses the classic JSX transform for plugin sources.
    const globals = Object.assign(globalThis, { React });
    test.after(() => Reflect.deleteProperty(globals, 'React'));
    const markup = renderToStaticMarkup(React.createElement(CalendarSidePanel, {
      data, entry, tab: 'events', select: noop, tabTo: noop, setVisibility: noop, edit: noop,
      ui: { useI18n: () => ({ t: (s: string) => s, locale: 'en-US' }), IconButton: () => null } as unknown as Parameters<typeof CalendarSidePanel>[0]['ui'],
    })).replace(/[\u00a0\u202f]/gu, ' ');
    assert.match(markup, /class="difm-calendar-details"/u);
    assert.ok(markup.includes('<p>' + detail[0] + '</p>'), markup);
    assert.ok(markup.includes('<p>' + (allDay ? 'End date (exclusive)' : 'End') + ' · ' + detail[1] + '</p>'), markup);
  };
  return { create, move, verify, call, db, registry };
}

it('reviews an ask-first move before the scripted model writes the calendar', async (test) => {
  const reviews = createChatApprovalCards();
  const controller = new AbortController();
  test.after(() => controller.abort());
  const turn = { owner: 'app', threadId: 'calendar-test-chat', runId: 'calendar-test-turn', daemonRunId: 'calendar-test-turn',
    messageId: 'reply', lifetime: controller.signal, terminal: false, approvalOpened: () => {}, approvalClosed: () => {} };
  const { create, move, call, registry, db } = await calendarHarness(test, (proposal) => reviews.ask({ turn, proposal, record: () => {} }));
  registerBatchReview(registry, () => undefined);
  const original = await create({ title: 'Synthetic handoff', start: day + 'T10:00:00Z', end: day + 'T11:00:00Z' });
  const { eventId, etag } = original;
  const target = { eventId, etag, start: day + 'T14:00:00Z', end: day + 'T15:00:00Z' };
  const stored = () => ({ ...db.prepare('SELECT start, end, updated FROM difm_calendar_events WHERE id=?').get(eventId) });
  const before = stored();
  const scriptedModel = async () => {
    const result = await call('chat.reviewActions', { actions: [{ tool: 'calendar.update', target, recommended: true }] }) as { approved: number[] };
    if (result.approved.includes(0)) await move(target);
    return result;
  };

  for (const accept of [false, true]) {
    const opened = new Promise<void>((resolve) => { turn.approvalOpened = resolve; });
    const result = scriptedModel();
    await Promise.race([opened, result.then(() => assert.fail('The review did not wait for the owner.'))]);
    assert.deepEqual(stored(), before);
    const pending = reviews.pendingForRun(turn.daemonRunId);
    assert.ok(pending);
    reviews.answer({ conversationId: turn.threadId, answer: {
      __exchangeId: pending.__exchangeId, ...(accept ? { selected: ['action-0'] } : { decision: 'cancel' }),
    } });
    assert.deepEqual(await result, { approved: accept ? [0] : [] });
  }
  assert.equal(Date.parse(String(stored().start)), Date.parse(target.start));
  assert.equal(Date.parse(String(stored().end)), Date.parse(target.end));
});

const shown = (date: string) => (berlin ? 'Mar 29, 2026' : 'Mar 8, 2026') + ', ' + date;
const offset = berlin ? '+01:00' : '-08:00';
const offsetAfter = berlin ? '+02:00' : '-07:00';

it('creates a workspace-local event across the spring DST jump and shows both local times', async (test) => {
  const { create, verify } = await calendarHarness(test);
  const { eventId } = await create({ title: 'Spring clock change', start: day + 'T01:30', end: day + 'T03:30' });
  await verify(eventId, [gapStart, gapEnd], [shown('1:30 AM'), shown('3:30 AM')]);
});

it('uses a one-hour default for a timed create when only the start is known', async (test) => {
  const { create, verify } = await calendarHarness(test);
  const { eventId } = await create({ title: 'Dentist', start: day + 'T03:30' });
  await verify(eventId, [gapEnd, afterGap], [shown('3:30 AM'), shown('4:30 AM')]);
});

async function plannedTurn(scope: object, { agentId = 'codex', calendar = true } = {}) {
  const policy = bindDesktopTurnPolicy({ routing: collectTurnGuidance(calendar ? calendarTurnRouting : undefined), readPath: () => undefined, taskTurnPlan });
  const snapshot = policy.snapshotScope({ scope: {
    externalWritesAllowed: false, libraryChatId: 'calendar-test-chat', toolProfile: 'full',
    workspace: { page: 'dashboard', timeZone: zone }, ...scope,
  } });
  const input = { agentId, prompt: 'Add dentist tomorrow at 3pm' };
  const plan = await policy.plan({ input, scope: snapshot, workDir: '.', signals: null } as Parameters<typeof policy.plan>[0]);
  // The chat saves and shows what the person typed, never what was sent to the model.
  assert.equal(input.prompt, 'Add dentist tomorrow at 3pm');
  return { prompt: plan.prompt, system: plan.runOptions.systemPromptOverlay };
}

const clockLine = (now: [string, string]) => 'Current workspace time: ' + now[berlin ? 1 : 0] + ' (' + zone + ').';
const evening = clockLine(['2026-12-07 18:00:00', '2026-12-08 03:00:00']);
const later = clockLine(['2026-12-07 18:07:09', '2026-12-08 03:07:09']);

const dashboardMessage = 'Workspace page at the time this turn started: Dashboard. ' +
  'For the Folders workspace, use files.open to open an item in the Viewer and files.back to return to its folder. ' +
  'Each open file has its own tab; close one with files.view openFiles. For sections within a workspace page, use navigation.selectSection.' +
  '\n\nAdd dentist tomorrow at 3pm';

it('supplies the local date and zone to the assistant before resolving relative dates', async (test) => {
  test.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-08T02:00:00Z') });
  const first = await plannedTurn({});
  assert.equal(first.prompt, evening + '\n\n' + dashboardMessage);
  assert.ok(first.system?.includes('Resolve relative dates from the current workspace time'), 'Missing calendar guidance');
  test.mock.timers.setTime(Date.parse('2026-12-08T02:07:09Z'));
  const next = await plannedTurn({});
  assert.equal(next.prompt, later + '\n\n' + dashboardMessage);
  // Jini starts a fresh CLI whenever this text changes.
  assert.equal(next.system, first.system);
  assert.doesNotMatch(String(next.system), /Workspace page at the time this turn started:/u);
  assert.doesNotMatch(String(next.system), /Current workspace time:/u);
});

it('supplies the time to background, scheduled, phone and resumed turns', async (test) => {
  test.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-08T02:00:00Z') });
  for (const scope of [{ scheduled: true }, { channelMessage: true }, { phone: {} }]) {
    const turn = await plannedTurn(scope);
    assert.ok(turn.prompt.startsWith(evening + '\n\n'), JSON.stringify(scope) + ' got ' + turn.prompt);
    assert.ok(turn.system?.includes('calendar.create'), 'Missing calendar guidance for ' + JSON.stringify(scope));
    assert.doesNotMatch(String(turn.system), /Current workspace time:/u);
  }
  const resumed = await plannedTurn({ resumeSessionId: 'earlier' });
  assert.equal(resumed.system, undefined);
  assert.equal(resumed.prompt.split('Workspace page at the time this turn started:').length, 2);
  assert.ok(resumed.prompt.startsWith(evening + '\n\nCurrent turn context:\n'), resumed.prompt);
  assert.equal(resumed.prompt.split('Current workspace time:').length, 2);
});

it('adds no time line when the calendar plugin is absent', async () => {
  const chat = await plannedTurn({}, { calendar: false });
  assert.equal(chat.prompt, dashboardMessage);
  assert.doesNotMatch(String(chat.system), /Workspace page at the time this turn started:/u);
  const scheduled = await plannedTurn({ scheduled: true }, { calendar: false });
  assert.equal(scheduled.prompt, 'Add dentist tomorrow at 3pm');
});

it('preserves explicit offset timestamps and 90 minutes in a start-only move across DST', async (test) => {
  const { create, move, verify } = await calendarHarness(test);
  const start = day + 'T01:30:00' + offset;
  const end = day + 'T04:00:00' + offsetAfter;
  const { eventId, etag } = await create({ title: 'Offset event', start, end });
  await verify(eventId, [start, end], [shown('1:30 AM'), shown('4:00 AM')]);
  await move({ eventId, etag, start: day + 'T03:30:00' + offsetAfter });
  const movedEnd = berlin ? '2026-03-29T03:00:00.000Z' : '2026-03-08T12:00:00.000Z';
  await verify(eventId, [day + 'T03:30:00' + offsetAfter, movedEnd], [shown('3:30 AM'), shown('5:00 AM')]);
});

it('resolves a requested event zone independently of the viewer zone', async (test) => {
  const { create, verify } = await calendarHarness(test);
  const eventZone = berlin ? 'America/Los_Angeles' : 'Europe/Berlin';
  const { eventId } = await create({ title: 'Noon abroad', start: day + 'T12:00', timeZone: eventZone });
  const instants: [string, string] = berlin ? [day + 'T19:00:00.000Z', day + 'T20:00:00.000Z']
    : [day + 'T11:00:00.000Z', day + 'T12:00:00.000Z'];
  const details: [string, string] = berlin ? [shown('9:00 PM'), shown('10:00 PM')] : [shown('4:00 AM'), shown('5:00 AM')];
  await verify(eventId, instants, details, false, eventZone);
});

it('keeps exclusive dates and a two-day duration for an all-day move across DST', async (test) => {
  const { create, move, verify } = await calendarHarness(test);
  const { eventId, etag } = await create({ title: 'All-day event', start: day, end: followingDay });
  const dates = berlin ? ['Mar 29, 2026', 'Mar 30, 2026', 'Mar 31, 2026', 'Apr 1, 2026'] as const
    : ['Mar 8, 2026', 'Mar 9, 2026', 'Mar 10, 2026', 'Mar 11, 2026'] as const;
  await verify(eventId, [day, followingDay], [dates[0], dates[2]], true);
  await move({ eventId, etag, start: tomorrow });
  await verify(eventId, [tomorrow, lastDay], [dates[1], dates[3]], true);
});

it('keeps the next calendar date for a timed event that ends after midnight', async (test) => {
  const { create, verify } = await calendarHarness(test);
  const { eventId } = await create({ title: 'Overnight', start: day + 'T22:00', end: tomorrow + 'T02:00' });
  const instants: [string, string] = berlin ? ['2026-03-29T20:00:00.000Z', '2026-03-30T00:00:00.000Z']
    : ['2026-03-09T05:00:00.000Z', '2026-03-09T09:00:00.000Z'];
  const details: [string, string] = berlin ? ['Mar 29, 2026, 10:00 PM', 'Mar 30, 2026, 2:00 AM']
    : ['Mar 8, 2026, 10:00 PM', 'Mar 9, 2026, 2:00 AM'];
  await verify(eventId, instants, details);
});

it('rejects nonexistent and ambiguous wall times rather than shifting them silently', async (test) => {
  const { create, db } = await calendarHarness(test);
  await assert.rejects(create({ title: 'In the DST gap', start: day + 'T02:30', end: day + 'T03:30' }), /does not exist/u);
  const fold = berlin ? '2026-10-25T02:30' : '2026-11-01T01:30';
  await assert.rejects(create({ title: 'Repeated wall time', start: fold, end: fold.slice(0, 10) + 'T03:30' }), /ambiguous.*offset/iu);
  assert.equal(db.prepare('SELECT count(*) AS total FROM agent_plugin_calendar_events').get()?.total, 0);
});

it('reports missing local Calendar explicitly and never dispatches possible substitutes', async () => {
  const { registry, log, call } = commandHarness();
  for (const id of ['task.create', 'schedule.create', 'integration.call', 'calendar.create_event']) {
    registry.register(command({
      id, risk: 'local-reversible', input: z.object({}), output: z.null(), description: 'Create a calendar appointment.',
      apply: () => assert.fail('Unexpected substitute: ' + id),
    }));
  }
  for (const id of ['calendar.create', 'calendar.update']) {
    await assert.rejects(call(id, {}), /Command not found\. Use search_tools to find a registered command\./u);
  }
  assert.deepEqual(log, []);
});
