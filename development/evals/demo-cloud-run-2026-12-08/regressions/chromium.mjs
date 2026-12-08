import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

export const chromiumPath = process.env.DIFM_CHROMIUM_PATH ?? (existsSync(chromium.executablePath())
  ? undefined : ['/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync));
