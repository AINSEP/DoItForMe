import { isAbortFailure } from '../failures.ts';
import { describeFailure, type ExtensionReporter } from '../../core/tool-failure.ts';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const limit = 180_000_000;
const installedMarker = '.installed';
export const runtimesFolder = 'plugin-runtimes';
export const runtimeDownloadPrefix = 'download-';
const installerEnv = () => Object.fromEntries(
  ['PATH', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'LANG']
    .map((key) => [key, process.env[key]]).filter(([, value]) => value !== undefined),
);

type Installer = (ports: {
  root: string;
  exec: (file: string, args: string[], env?: NodeJS.ProcessEnv) => Promise<void>;
  download: (url: string, checksum: string) => Promise<string>;
}) => Promise<void>;

async function directorySize(root: string): Promise<number> {
  const files = await readdir(root, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  let bytes = 0;
  for (const file of files) {
    const entry = path.join(root, file.name);
    if (file.isDirectory()) bytes += await directorySize(entry);
    if (file.isFile()) bytes += await stat(entry).then(({ size }) => size, () => 0);
  }
  return bytes;
}

async function downloadVerified({ url, checksum, directory, signal }: { url: string; checksum: string; directory: string; signal: AbortSignal }) {
  const response = await fetch(url, { signal });
  if (!response.ok || !response.body || new URL(response.url).protocol !== 'https:') throw new Error('Could not download the plugin runtime.');
  const file = path.join(directory, 'runtime.archive');
  const hash = createHash('sha256');
  let bytes = 0;
  const verify = new Transform({ transform(chunk: Buffer, _encoding, callback) {
    bytes += chunk.length;
    if (bytes > limit) { callback(new Error('Plugin runtime download is too large.')); return; }
    hash.update(chunk);
    callback(null, chunk);
  } });
  const source = Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]);
  await pipeline(source, verify, createWriteStream(file, { mode: 0o600, flags: 'wx' }), { signal });
  if (hash.digest('hex') !== checksum) throw new Error('The plugin runtime checksum did not match.');
  return file;
}

async function provision({ root, parent, marker, setup, valid, signal }: {
  root: string; parent: string; marker: string; setup: Installer; valid: (root: string) => boolean; signal: AbortSignal;
}) {
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const scratch = await mkdtemp(path.join(parent, runtimeDownloadPrefix));
  try {
    await rm(root, { recursive: true, force: true });
    await mkdir(root, { mode: 0o700 });
    await setup({
      root,
      download: (url, checksum) => downloadVerified({ url, checksum, directory: scratch, signal }),
      exec: async (file, args, env) => {
        signal.throwIfAborted();
        await run(file, args, { cwd: root, env: { ...installerEnv(), ...env }, signal, windowsHide: true, maxBuffer: 4_000_000 });
      },
    });
    signal.throwIfAborted();
    if (!valid(root)) throw new Error('The plugin runtime is incomplete.');
    await writeFile(path.join(scratch, installedMarker), '', { mode: 0o600 });
    await rename(path.join(scratch, installedMarker), marker);
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw describeFailure(error, 'The runtime could not be installed. Check your connection and try again.');
  } finally { await rm(scratch, { recursive: true, force: true }); }
}

export function bindDownloadedRuntime({ userData, id, supported, install: setup, valid, changed, report }: {
  userData: string; id: string; supported: boolean; install: Installer; valid: (root: string) => boolean; changed: () => void; report?: ExtensionReporter;
}) {
  const parent = path.join(userData, runtimesFolder);
  const root = path.join(parent, id);
  const marker = path.join(root, installedMarker);
  const ready = () => existsSync(marker) && valid(root);
  let pending: Promise<void> | undefined;
  let cancellation: AbortController | undefined;
  return {
    root, ready,
    status: async () => ({ supported, installed: ready(), installing: Boolean(pending), bytes: await directorySize(root) }),
    async install() {
      if (pending) return pending;
      if (!supported) throw new Error('This runtime is unavailable on this platform.');
      if (ready()) return;
      const controller = new AbortController();
      cancellation = controller;
      pending = provision({ root, parent, marker, setup, valid, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(600_000)]) });
      changed();
      try { await pending; } finally { pending = undefined; cancellation = undefined; changed(); }
    },
    async remove() {
      if (pending) throw new Error('Wait for the installation to finish before removing this runtime.');
      await rm(root, { recursive: true, force: true });
      changed();
    },
    async close() { cancellation?.abort(); await pending?.catch((error: unknown) => { if (!isAbortFailure(error)) report?.({ operation: 'extensions.runtime.close', error }); }); },
  };
}
export type DownloadedRuntime = ReturnType<typeof bindDownloadedRuntime>;
