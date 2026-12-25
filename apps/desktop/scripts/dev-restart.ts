import { existsSync, watch } from 'node:fs';
import path from 'node:path';
import { onDevStop, type launchChild } from './dev-process.ts';

type Launch = () => ReturnType<typeof launchChild>;
const ignored = /(?:^|\/)(?:dist|node_modules|\.git|\.cache|\.dev-app)(?:\/|$)|\.tsbuildinfo$/u;
// Vite hot-reloads the renderer and every React folder, so restarting Electron for them loses its state for nothing.
const interfaceFile = /(?:^|\/)(?:renderer|react)(?:\/|$)/u;
const testFile = /(?:^|\/)(?:test|tests|__tests__|fixtures)\/|\.(?:test|spec)\.[^/]+$/u;
// Markdown is documentation unless the app reads it at run time: agent skills and prompts.
const runtimeMarkdown = /^plugins\/agent\/(?:skill-sources\/|(?:[^/]+\/)+(?:skills|prompts)\/).*\.md$|^features\/[^/]+\/src\/(?:[^/]+\/)*prompts\/.*\.md$/u;
const runtimeSource = /\.(?:[cm]?[jt]sx?|json|css|html|svg|png|ttf|txt)$/u;
const legalText = /(?:^|\/)(?:LICEN[CS]E|NOTICE|README)[^/]*$/iu;
const rootInput = /^(?:apps\/desktop\/)?(?:package\.json|pnpm-(?:lock|workspace)\.yaml|tsconfig[^/]*\.json|\.npmrc)$/u;

/** Whether saving this workspace-relative file has to rebuild and restart the Electron main process. */
export function restartsMain(file: string) {
  const relative = file.replaceAll('\\', '/');
  if (rootInput.test(relative)) return true;
  if (ignored.test(relative) || interfaceFile.test(relative) || testFile.test(relative)) return false;
  if (relative.endsWith('.md')) return runtimeMarkdown.test(relative);
  return runtimeSource.test(relative) && !legalText.test(relative);
}

function mainSourceRoots(appRoot: string) {
  const workspace = path.resolve(appRoot, '../..');
  const appDirectories = ['main', 'preload', 'contracts', 'features', 'plugin-hosts'].map((dir) => path.join(appRoot, 'src', dir));
  const workspaceDirectories = ['packages', 'features', 'plugins/agent', 'apps/chrome-extension', 'apps/chrome-native-host']
    .map((dir) => path.join(workspace, dir));
  return [
    ...[...appDirectories, ...workspaceDirectories, path.join(appRoot, 'scripts')].map((root) => ({ root, recursive: true })),
    ...[appRoot, workspace].map((root) => ({ root, recursive: false })),
  ].filter(({ root }) => existsSync(root));
}

function watchMainSource({ workspace, root, recursive, changed, stop }: {
  workspace: string; root: string; recursive: boolean; changed: () => void; stop: () => void;
}) {
  const prefix = path.relative(workspace, root);
  return watch(root, { recursive }, (_event, file) => {
    // The two shallow watchers only exist for root config files; their folders have their own watchers.
    const relative = file && path.join(prefix, file).replaceAll('\\', '/');
    if (!relative || (recursive ? restartsMain(relative) : rootInput.test(relative))) changed();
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
    for (const source of mainSourceRoots(appRoot)) watchers.push(watchMainSource({ ...source, workspace: path.resolve(appRoot, '../..'), changed, stop }));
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
