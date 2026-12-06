import { appendFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { runBrowserHost } from '../../apps/desktop/dist/web/web-host/index.js';
import { fakeComputer, fakeComputerControls } from './fake-computer.mjs';
import { fakeFeedReader } from './fake-feed.mjs';
import { createFakeCalendar } from './fake-calendar.mjs';

const dataDir = process.env.DIFM_USER_DATA_DIR;
if (!dataDir || process.env.DIFM_DEV_OPEN !== '0') throw new Error('Use an isolated browser profile for evals.');
const file = path.join(dataDir, 'eval-events.jsonl');
const observeEvalEvent = (entry) => appendFileSync(file, JSON.stringify({ at: Date.now(), ...entry }) + '\n', { mode: 0o600 });
const fixtures = JSON.parse(process.env.DIFM_EVAL_FIXTURES ?? '{}');
const fixtureOrigin = fixtures.browserOrigin;
if (fixtureOrigin !== undefined) {
  const local = new URL(fixtureOrigin);
  if (local.origin !== fixtureOrigin || local.protocol !== 'http:' || local.hostname !== 'localhost' || !local.port) {
    throw new Error('The only allowed eval browser origin is a loopback HTTP fixture with an explicit port.');
  }
}
await runBrowserHost({
  evalBrowser: fixtureOrigin ? { origin: fixtureOrigin } : {},
  mailFixture: fixtures.mail ? JSON.parse(readFileSync(new URL('./morning-inbox.json', import.meta.url), 'utf8')) : undefined,
  feedReader: fixtures.feed ? fakeFeedReader(dataDir) : undefined,
  computerProvider: fixtures.computer ? fakeComputer(dataDir) : undefined,
  computerControls: fixtures.computer ? fakeComputerControls : undefined,
  transcriptionFixture: fixtures.transcription ? async (signal) => {
    signal.throwIfAborted();
    observeEvalEvent({ event: 'fixture.transcription' });
    return { segments: [{ startMs: 0, endMs: 1800, text: 'Rae will bring the blue lantern tags to the dock tomorrow. Do not order new lanterns.' }] };
  } : undefined,
  env: { ...process.env }, appRoot: process.cwd(), observeEvalEvent,
  calendarProvider: process.env.DIFM_EVAL_CALENDAR === '1' ? createFakeCalendar(dataDir) : undefined,
});
