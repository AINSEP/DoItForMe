import { existsSync } from 'node:fs';

export const chromiumPath = process.env.DIFM_CHROMIUM_PATH ?? ['/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
