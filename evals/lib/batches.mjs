import { bridge } from './drive.mjs';
import { errorMessage } from './redact.mjs';

export function parseBatchSize(value) {
  if (!/^(1[5-9]|2[0-9]|30)$/u.test(value)) throw new Error('--batch-size must be an integer from 15 to 30.');
  return Number(value);
}

export function launchProfile({ c, engine }) {
  const reminder = c.fixtureRequirements === 'reminders'
    ? c.id.endsWith('-retry') ? 'retry' : 'delivery'
    : undefined;
  return {
    engine, clock: c.clock, reminder, reminderRetry: c.reminderRetry === true,
    calendarCapture: c.fixtureRequirements === 'local-calendar',
    disabledCalendar: c.fixtureRequirements === 'today', demoSeed: Boolean(c.demo),
    browser: Boolean(c.browserFixture), feed: Boolean(c.feedFixture),
    computer: Boolean(c.computerFixture), transcription: Boolean(c.transcriptionFixture),
  };
}

export function planBatches(runs, size, fresh) {
  if (fresh) return runs.map((run) => [run]);
  const groups = new Map();
  for (const run of runs) {
    const key = JSON.stringify(launchProfile(run));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(run);
  }
  return [...groups.values()].flatMap((group) => {
    const batches = [];
    for (let i = 0; i < group.length; i += size) batches.push(group.slice(i, i + size));
    return batches;
  });
}

const pluginStates = async (page) => Object.fromEntries(
  (await bridge({ page, call: 'plugins.list', confirmDialogs: false })).map(({ id, enabled }) => [id, enabled]),
);

async function restorePlugins(page, baseline) {
  for (const [id, enabled] of Object.entries(await pluginStates(page))) {
    if (Object.hasOwn(baseline, id) && baseline[id] !== enabled) {
      await bridge({ page, call: 'plugins.toggle', input: { id, enabled: baseline[id] }, confirmDialogs: false });
    }
  }
}

async function pluginLeftovers(page, baseline) {
  const current = await pluginStates(page);
  return [...new Set([...Object.keys(baseline), ...Object.keys(current)])]
    .filter((id) => baseline[id] !== current[id]).map((id) => 'plugin: ' + id);
}

export async function captureBaseline({ host, app }) {
  const plugins = await pluginStates(app.page);
  await host.command('baseline');
  return plugins;
}

async function restoreSession({ host, app, clock, plugins, profile }) {
  await host.command('quiesce');
  if (profile.computer) {
    await bridge({ page: app.page, call: 'commands.invoke', input: { id: 'computer.stop', input: {} }, confirmDialogs: false });
  }
  await restorePlugins(app.page, plugins);
  const renderer = await app.park();
  await host.command('restore');
  clock?.reset();
  return renderer;
}

// Restoring and checking a batch baseline replaces this legacy bridge reset:
/**
 * Best-effort clean slate between cases without restarting the server (--shared-data only): removes to-dos and other
 * tasks, schedules and memories, and restores English, light theme and the dock button. Trash, docs,
 * sheets, decks and Library files stay (emptying Trash needs a confirm), so those checks only count
 * items touched during the case (`fresh`).
 */
export async function resetSession(session) {
  const { host, app, plugins, browserFixture } = session;
  const leftovers = [];
  try {
    leftovers.push(...await restoreSession(session));
    await browserFixture?.reset();
  } catch (error) {
    leftovers.push(errorMessage(error));
  }
  try {
    leftovers.push(...await host.command('check'));
    if (!leftovers.length) {
      await app.load();
      leftovers.push(...await pluginLeftovers(app.page, plugins));
    }
    if (!leftovers.length) await host.command('resume');
  } catch (error) {
    leftovers.push(errorMessage(error));
  }
  return leftovers;
}
