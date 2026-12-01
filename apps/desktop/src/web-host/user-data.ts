import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { resolveElectronUserDataDir } from '@jini-ai/platform/fs';

export function resolveWebUserData({ appName, env, platform }: { appName: string; env: NodeJS.ProcessEnv; platform: NodeJS.Platform }, {
  exists = existsSync, home = homedir,
} = {}) {
  const override = env['DIFM_USER_DATA_DIR']?.trim();
  if (override) return path.resolve(override);
  const current = resolveElectronUserDataDir({ appName, env, platform, homeDir: home() });
  if (!current) throw new Error('Set DIFM_USER_DATA_DIR to the Do It For Me data directory.');
  const legacy = path.join(path.dirname(current), 'DoItForMe');
  return !exists(current) && exists(legacy) ? legacy : current;
}
