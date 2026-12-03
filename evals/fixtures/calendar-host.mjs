import { runBrowserHost } from '../../apps/desktop/dist/web/web-host/index.js';
import { createFakeCalendar } from './fake-calendar.mjs';

const dataDir = process.env.DIFM_USER_DATA_DIR;
if (!dataDir || process.env.DIFM_DEV_OPEN !== '0') throw new Error('Use an isolated browser profile for the fake calendar.');
await runBrowserHost({ env: { ...process.env }, appRoot: process.cwd(), calendarProvider: createFakeCalendar(dataDir) });
