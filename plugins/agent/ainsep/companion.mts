import { access, readFile, realpath, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

export const installUrl = 'https://github.com/AINSEP/ainsep-in-browsers/blob/main/docs/companion.md';
export const minimumBridge = 14;
import type { Launch } from './run-config.mjs';

// Jini's launch-mcp.mjs starts a child process at module load. DIFM needs a
// discovery API that reports installation and bridge compatibility and returns
// a validated launch descriptor for the host to bind to a run.

// The upstream installer owns this file and the referenced executable. Never search PATH or run a shell.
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

function inside(root: string, file: string) {
  const relative = path.relative(root, file);
  return relative !== '' && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

// The normal installation uses upstream discovery. Only the private eval host can opt into
// the override, and it must use a real file and entry point contained in its disposable root.
export async function readCompanion(evalRoot?: string) {
  try {
    let file = discoveryPath(process.platform, homedir(), process.env['LOCALAPPDATA']);
    if (evalRoot !== undefined) {
      const override = process.env['DIFM_EVAL_AINSEP_COMPANION'];
      if (!override || !path.isAbsolute(override) || !path.isAbsolute(evalRoot) ||
        await realpath(evalRoot) !== evalRoot || override !== path.join(evalRoot, 'companion.json')) {
        return { installed: false, bridgeVersion: null };
      }
      file = await realpath(override);
      if (file !== override || !inside(evalRoot, file)) return { installed: false, bridgeVersion: null };
    }
    const info = await stat(file);
    if (!info.isFile() || info.size > 64 * 1024) return { installed: true, bridgeVersion: null };
    const record = parseDiscovery(await readFile(file, 'utf8'));
    if (!record || record.bridgeVersion === null || record.bridgeVersion < minimumBridge)
      return { installed: true, bridgeVersion: record?.bridgeVersion ?? null };
    const { launch, bridgeVersion } = record;
    if (evalRoot !== undefined && (launch.command !== await realpath(process.execPath) ||
      !inside(evalRoot, launch.args[0]) || await realpath(launch.args[0]) !== launch.args[0])) {
      return { installed: true, bridgeVersion: null };
    }
    const available = await Promise.all([access(launch.command, constants.X_OK), access(launch.args[0], constants.R_OK)]).then(() => true, () => false);
    return { installed: true, bridgeVersion, launch: available ? launch : undefined };
  } catch (error) {
    return { installed: (error as NodeJS.ErrnoException).code !== 'ENOENT', bridgeVersion: null };
  }
}

export { type Launch, serverName, claudeConfig, addClaudeServer, addCodexServer } from './run-config.mjs';

export { bindFixtureBrowserRun } from './fixture-run.mjs';

export async function companionStatus({ evalRoot, enabled, live, signal }: {
  evalRoot?: string; enabled: () => boolean; live: (launch: Launch, signal?: AbortSignal) => Promise<readonly string[] | null>; signal?: AbortSignal;
}) {
  const { installed, bridgeVersion, launch } = await readCompanion(evalRoot);
  const active = enabled();
  return { installed, enabled: active, bridgeVersion, compatible: bridgeVersion !== null && bridgeVersion >= minimumBridge,
    browsers: active && launch ? await live(launch, signal).catch(unavailableInventory) : null, installUrl };
}

function unavailableInventory(error: unknown) {
  if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) return null;
  // The workspace remains usable. Do not put the disconnection's details in the log.
  console.warn('[difm] Could not read the AINSEP browser inventory.');
  return null;
}
