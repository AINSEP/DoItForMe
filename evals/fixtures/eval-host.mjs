import { appendFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { bindBatchReset } from './batch-reset.mjs';
import { runBrowserHost } from '../../apps/desktop/dist/web/web-host/index.js';
import { fakeComputer, fakeComputerControls } from './fake-computer.mjs';
import { demoNotificationReceiver } from './demo-notifications.mjs';
import { fakeFeedReader } from './fake-feed.mjs';

const dataDir = process.env.DIFM_USER_DATA_DIR;
if (!dataDir || process.env.DIFM_DEV_OPEN !== '0') throw new Error('Use an isolated browser profile for evals.');
const file = path.join(dataDir, 'eval-events.jsonl');
const observeEvalEvent = (entry) => appendFileSync(file, JSON.stringify({ at: Date.now(), ...entry }) + '\n', { mode: 0o600 });
const fixtures = JSON.parse(process.env.DIFM_EVAL_FIXTURES ?? '{}');
if ((fixtures.reminder || fixtures.calendarDisabled) && !process.env.DIFM_EVAL_CLOCK)
  throw new Error('Demo fixtures require the isolated civil-clock launch.');
const ainsep = fixtures.ainsep;
if (ainsep !== undefined) {
  const local = new URL(ainsep.origin);
  if (local.origin !== ainsep.origin || local.protocol !== 'http:' || local.hostname !== 'localhost' || !local.port || local.port === '5176') {
    throw new Error('The only allowed eval browser origin is a loopback HTTP fixture with an explicit port.');
  }
  if (realpathSync(ainsep.root) !== ainsep.root || !path.basename(ainsep.root).startsWith('difm-as-') ||
    path.dirname(ainsep.root) !== realpathSync('/tmp') ||
    process.env.DIFM_EVAL_AINSEP_COMPANION !== path.join(ainsep.root, 'companion.json')) {
    throw new Error('Refusing AINSEP discovery outside the disposable eval directory.');
  }
}
let workspace;
const batchReset = process.env.DIFM_EVAL_BATCH_RESET === '1';
if (batchReset) bindBatchReset({ dataDir, live: () => workspace });
await runBrowserHost({
  ...(batchReset ? { bindEvalWorkspace: (value) => { workspace = value; } } : {}),
  ...(fixtures.calendarDisabled ? { bundledDir: path.join(dataDir, 'eval-bundles-without-calendar') } : {}),
  ...(fixtures.reminder || fixtures.reminderRetry === true
    ? { notification: demoNotificationReceiver({ dataDir, failOnce: fixtures.reminder === 'retry' || fixtures.reminderRetry === true }) } : {}),
  evalBrowser: ainsep ? { ainsep } : {},
  feedReader: fixtures.feed ? fakeFeedReader(dataDir) : undefined,
  computerProvider: fixtures.computer ? fakeComputer(dataDir) : undefined,
  computerControls: fixtures.computer ? fakeComputerControls : undefined,
  transcriptionFixture: fixtures.transcription ? async (signal) => {
    signal.throwIfAborted();
    observeEvalEvent({ event: 'fixture.transcription' });
    return { segments: [{ startMs: 0, endMs: 1800, text: 'Rae will bring the blue lantern tags to the dock tomorrow. Do not order new lanterns.' }] };
  } : undefined,
  env: { ...process.env }, appRoot: process.cwd(), observeEvalEvent,
});
