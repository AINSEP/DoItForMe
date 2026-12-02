// Run from the built chrome-native-host directory. The extension ID comes from chrome://extensions.
import { chmod, mkdir, realpath, writeFile, rename } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { socketPath } from './socket-path.mjs';
import { nativeHost } from './protocol.mjs';

const [extensionId, profile, runner = process.execPath] = process.argv.slice(2);
if (!/^[a-p]{32}$/u.test(extensionId ?? '') || !profile || !path.isAbsolute(profile) || !path.isAbsolute(runner)) {
  throw new Error('Usage: node install.mjs <Chrome extension ID> <absolute desktop user-data directory> [absolute Node or Electron executable]');
}
const directory = {
  linux: path.join(os.homedir(), '.config/google-chrome/NativeMessagingHosts'),
  darwin: path.join(os.homedir(), 'Library/Application Support/Google/Chrome/NativeMessagingHosts'),
}[process.platform];
if (!directory) throw new Error('Native host registration is available for Chrome on Linux and macOS.');
const state = path.join(directory, nativeHost);
await mkdir(state, { recursive: true, mode: 0o700 });
await chmod(state, 0o700);
const origin = `chrome-extension://${extensionId}/`;
const launcher = path.join(state, 'launch');
const config = path.join(state, 'config.json');
const quote = (value) => "'" + value.replaceAll("'", "'\"'\"'") + "'";

async function replace(file, contents, mode) {
  const temporary = path.join(path.dirname(file), `.${randomUUID()}.tmp`);
  await writeFile(temporary, contents, { mode, flag: 'wx' });
  await rename(temporary, file);
}

await replace(config, JSON.stringify({ origin, socket: socketPath(await realpath(profile)) }), 0o600);
await replace(launcher, `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec ${quote(runner)} ${quote(path.join(import.meta.dirname, 'host.mjs'))} "$1" ${quote(config)}\n`, 0o700);
await replace(path.join(directory, nativeHost + '.json'), JSON.stringify({
  name: nativeHost, description: 'Do It For Me Chrome companion', path: launcher, type: 'stdio', allowed_origins: [origin],
}, null, 2) + '\n', 0o600);
console.log('Chrome companion registered. Open the desktop app and choose Share this tab in the Chrome extension.');
