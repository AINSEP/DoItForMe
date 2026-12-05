import { access, readFile, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

export const serverName = 'ainsep-browser';
export const installUrl = 'https://github.com/AINSEP/ainsep-in-browsers/blob/main/docs/companion.md';
export const minimumBridge = 14;
export type Launch = { command: string; args: [string, 'mcp'] };

function discoveryPath(platform: NodeJS.Platform, home: string, localAppData?: string) {
  if (platform === 'win32') return path.win32.join(localAppData || path.win32.join(home, 'AppData', 'Local'), 'ainsep', 'companion.json');
  return path.posix.join(home, '.local', 'share', 'ainsep', 'companion.json');
}

function parseDiscovery(raw: string) {
  const record = JSON.parse(raw) as Record<string, unknown> | null;
  if (record?.schema !== 1 || typeof record.node !== 'string' || typeof record.entry !== 'string'
    || !path.isAbsolute(record.node) || !path.isAbsolute(record.entry)) return;
  const bridgeVersion = typeof record.bridgeVersion === 'number' && Number.isSafeInteger(record.bridgeVersion)
    && record.bridgeVersion >= 0 ? record.bridgeVersion : null;
  const launch: Launch = { command: record.node, args: [record.entry, 'mcp'] };
  return { bridgeVersion, launch };
}

// The upstream installer owns this file and the referenced executable. Never search PATH or run a shell.
export async function readCompanion() {
  const file = discoveryPath(process.platform, homedir(), process.env['LOCALAPPDATA']);
  try {
    const info = await stat(file);
    if (!info.isFile() || info.size > 64 * 1024) return { installed: true, bridgeVersion: null };
    const record = parseDiscovery(await readFile(file, 'utf8'));
    if (!record || record.bridgeVersion === null || record.bridgeVersion < minimumBridge)
      return { installed: true, bridgeVersion: record?.bridgeVersion ?? null };
    const { launch, bridgeVersion } = record;
    const available = await Promise.all([access(launch.command, constants.X_OK), access(launch.args[0], constants.R_OK)]).then(() => true, () => false);
    return { installed: true, bridgeVersion, launch: available ? launch : undefined };
  } catch (error) {
    return { installed: (error as NodeJS.ErrnoException).code !== 'ENOENT', bridgeVersion: null };
  }
}
