import { once } from 'node:events';
import { readFile, lstat } from 'node:fs/promises';
import { connect } from 'node:net';
import path from 'node:path';
import { frames, maxExtensionFrame, maxHostFrame } from './framing.mjs';

async function relay(source, target, limit) {
  for await (const frame of frames(source, limit)) {
    if (!target.write(frame)) await once(target, 'drain');
  }
}

const [, , origin, configPath] = process.argv;
try {
  const info = await lstat(configPath);
  if (!info.isFile() || info.uid !== process.getuid() || (info.mode & 0o077) !== 0 || info.size > 2048) {
    throw new Error('Invalid native host configuration.');
  }
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  if (!/^chrome-extension:\/\/[a-p]{32}\/$/u.test(origin ?? '') || origin !== config.origin || !path.isAbsolute(config.socket)) {
    throw new Error('Chrome extension is not registered.');
  }
  const directory = await lstat(path.dirname(config.socket));
  const endpoint = await lstat(config.socket);
  if (!directory.isDirectory() || directory.uid !== process.getuid() || (directory.mode & 0o077) !== 0 ||
      !endpoint.isSocket() || endpoint.uid !== process.getuid() || (endpoint.mode & 0o077) !== 0) {
    throw new Error('The app socket is unavailable.');
  }
  const socket = connect(config.socket);
  try {
    await Promise.race([relay(process.stdin, socket, maxExtensionFrame), relay(socket, process.stdout, maxHostFrame)]);
  } finally {
    socket.destroy();
    process.stdin.destroy();
  }
} catch {
  console.error('The Do It For Me Chrome bridge is unavailable. Open the desktop app and check companion registration.');
  process.exitCode = 1;
}
