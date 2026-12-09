import { watch } from 'node:fs';
import path from 'node:path';
import { launchChild } from './dev-process.ts';

type Launch = () => ReturnType<typeof launchChild>;
const source = /\.(?:[cm]?tsx?|[cm]?js|json)$/u;
const ignored = /(?:^|[/\\])(?:dist|node_modules|\.git|\.cache)(?:[/\\]|$)|\.tsbuildinfo$/u;

function mainSourceRoots(appRoot: string) {
  const workspace = path.resolve(appRoot, '../..');
  return [
    ...['main', 'preload', 'contracts', 'features'].map((dir) => path.join(appRoot, 'src', dir)),
    ...['packages', 'features', 'plugins/agent'].map((dir) => path.join(workspace, dir)),
  ];
}

function isMainSource(file: string | null) {
  return file && source.test(file) && !ignored.test(file) &&
    !/(?:^|[/\\])(?:renderer|react)(?:[/\\]|$)|\.test\.[cm]?tsx?$/u.test(file);
}

function watchMainSource(root: string, changed: (file: string | null) => void, stop: () => void) {
  return watch(root, { recursive: true }, (_event, file) => changed(file)).on('error', (error) => {
    console.error('[difm] Main source watcher failed:', error.message);
    stop();
  });
}

// Keep the active build running and coalesce edits made during it into the next build.
export async function watchDesktopMain({ appRoot, launch, build }: { appRoot: string; launch: Launch; build: Launch }) {
  let stopping = false;
  let dirty = false;
  let building = false;
  let current: ReturnType<Launch> | undefined;
  let wake: (() => void) | undefined;
  let debounce: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    stopping = true;
    current?.stop();
    wake?.();
  };
  const changed = (file: string | null) => {
    if (!isMainSource(file)) return;
    dirty = true;
    clearTimeout(debounce);
    debounce = setTimeout(() => { if (!building) current?.stop(); wake?.(); }, 120);
  };
  const watchers: ReturnType<typeof watch>[] = [];
  const run = async (start: Launch) => {
    current = start();
    try { return await current.exited; }
    finally { current.reap(); current = undefined; }
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    for (const root of mainSourceRoots(appRoot)) watchers.push(watchMainSource(root, changed, stop));
    let code = await run(launch);
    while (!stopping && dirty) {
      dirty = false;
      clearTimeout(debounce);
      console.info('[difm] Rebuilding Electron main process');
      building = true;
      code = await run(build);
      building = false;
      clearTimeout(debounce);
      if (stopping || dirty) continue;
      if (code) await new Promise<void>((resolve) => { wake = resolve; });
      else code = await run(launch);
      wake = undefined;
    }
    return stopping ? 0 : code;
  } finally {
    clearTimeout(debounce);
    for (const watcher of watchers) watcher.close();
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
  }
}
