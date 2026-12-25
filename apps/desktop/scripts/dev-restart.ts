import { watch } from 'node:fs';
import path from 'node:path';
import { onDevStop, type launchChild } from './dev-process.ts';

type Launch = () => ReturnType<typeof launchChild>;
const ignored = /(?:^|[/\\])(?:dist|node_modules|\.git|\.cache|\.dev-app)(?:[/\\]|$)|\.tsbuildinfo$/u;
const rootInputs = /^(?:package\.json|pnpm-(?:lock|workspace)\.yaml|tsconfig.*\.json|\.npmrc)$/u;

function mainSourceRoots(appRoot: string) {
  const workspace = path.resolve(appRoot, '../..');
  const appDirectories = ['main', 'preload', 'contracts', 'features', 'plugin-hosts'].map((dir) => path.join(appRoot, 'src', dir));
  const workspaceDirectories = ['packages', 'features', 'plugins/agent', 'apps/chrome-extension', 'apps/chrome-native-host',
    'development/scripts'].map((dir) => path.join(workspace, dir));
  return {
    directories: [...appDirectories, ...workspaceDirectories, path.join(appRoot, 'scripts')],
    configs: [appRoot, workspace],
  };
}

function watchMainSource({ root, recursive, changed, stop }: {
  root: string; recursive: boolean; changed: (file: string | null) => void; stop: () => void;
}) {
  return watch(root, { recursive }, (_event, file) => {
    if (!file || (recursive ? !ignored.test(file) : rootInputs.test(file))) changed(file);
  }).on('error', (error) => {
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
  const changed = () => {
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
  const offStop = onDevStop(stop);
  try {
    const { directories, configs } = mainSourceRoots(appRoot);
    for (const root of directories) watchers.push(watchMainSource({ root, recursive: true, changed, stop }));
    for (const root of configs) watchers.push(watchMainSource({ root, recursive: false, changed, stop }));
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
    offStop();
  }
}
