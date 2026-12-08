// Imported only by the runner's isolated host, before the application imports or captures Date.now.
import { installHostClock } from '../lib/demo-clock.mjs';
const { DIFM_USER_DATA_DIR: dataDir, DIFM_EVAL_CLOCK: spec, DIFM_DEV_OPEN: open } = process.env;
if (!dataDir || open !== '0' || !spec) throw new Error('The eval civil clock requires an isolated browser host.');
installHostClock(JSON.parse(spec), dataDir);
