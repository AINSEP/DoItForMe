import { appendFileSync } from 'node:fs';
import path from 'node:path';
import { runBrowserHost } from '../../apps/desktop/dist/web/web-host/index.js';
import { createFakeCalendar } from './fake-calendar.mjs';

const dataDir = process.env.DIFM_USER_DATA_DIR;
if (!dataDir || process.env.DIFM_DEV_OPEN !== '0') throw new Error('Use an isolated browser profile for evals.');
const file = path.join(dataDir, 'eval-events.jsonl');
const observeEvalEvent = (entry) => appendFileSync(file, JSON.stringify({ at: Date.now(), ...entry }) + '\n', { mode: 0o600 });
await runBrowserHost({
  env: { ...process.env }, appRoot: process.cwd(), observeEvalEvent,
  calendarProvider: process.env.DIFM_EVAL_CALENDAR === '1' ? createFakeCalendar(dataDir) : undefined,
});
