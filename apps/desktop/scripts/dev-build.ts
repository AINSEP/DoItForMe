import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';
import { filesIn, runDevBuild, type BuildStep } from './dev-build-cache.ts';
import { featureAssets, projectsStep } from './dev-build-projects.ts';
import { onDevStop } from './dev-process.ts';

const app = path.resolve(import.meta.dirname, '..');
const root = path.resolve(app, '../..');
const resolve = (...parts: string[]) => path.join(root, ...parts);
const controller = new AbortController();
const offStop = onDevStop((signal) => controller.abort(new Error(`Desktop build interrupted by ${signal}.`)));
function pnpmPath() {
  const executable = process.env['npm_execpath'];
  if (!executable) throw new Error('Start the desktop development build through pnpm.');
  return executable;
}
const pnpm = pnpmPath();
const tsrs = path.join(path.dirname(createRequire(import.meta.url).resolve('tsrs/package.json')), 'bin/tsrs');

function exitCode(args: string[], cwd = app) {
  controller.signal.throwIfAborted();
  return new Promise<number>((done, reject) => {
    const child = spawn(process.execPath, args, { cwd, stdio: 'inherit', signal: controller.signal });
    let error: Error | undefined;
    child.once('error', (failure) => { error = failure; });
    child.once('close', (code, signal) => {
      if (error || code === null) reject(error ?? new Error(`${args.join(' ')} exited with ${signal}.`));
      else done(code);
    });
  });
}

async function run(args: string[], cwd = app) {
  const code = await exitCode(args, cwd);
  if (code !== 0) throw new Error(`${args.join(' ')} exited with ${code}.`);
}

const packageNames = ['mcp-oauth', 'memory', 'sheets', 'scheduler'];
const solutionFile = resolve('tsconfig.workspaces.json');
const solution = ts.readConfigFile(solutionFile, ts.sys.readFile);
if (solution.error) throw new Error(ts.flattenDiagnosticMessageText(solution.error.messageText, '\n'));
const references = (solution.config as { references: { path: string }[] }).references;
const shared = () => [
  ...['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.base.json', 'tsconfig.workspaces.json', '.npmrc'].map((file) => resolve(file)),
  ...['dev-build.ts', 'dev-build-cache.ts', 'dev-build-projects.ts', 'dev-process.ts', 'dev-signals.ts'].map((file) => path.join(app, 'scripts', file)),
  ...filesIn(resolve('packages/storage')),
];
const projectConfigs = references.map(({ path: entry }) => resolve(entry.endsWith('.json') ? entry : path.join(entry, 'tsconfig.json')));
const projects = 'workspace-projects';
// The reference projects import these packages' declarations, so they build first, as in `build:workspaces`.
const builtNames = [...packageNames, projects];

function buildStep({ name, inputs, outputs, dependencies, build }: {
  name: string; inputs: () => string[]; outputs: string[]; dependencies?: string[]; build: () => Promise<void>;
}): BuildStep {
  return {
    name, inputs: () => [...shared(), ...inputs()], dependencies,
    outputs: () => outputs.flatMap(filesIn),
    run: async () => {
      for (const output of outputs) rmSync(output, { recursive: true, force: true });
      await build();
    },
  };
}

function packageStep(name: string) {
  const dir = resolve('packages', name);
  return buildStep({
    name, inputs: () => filesIn(dir).filter((file) => !file.endsWith('.tsbuildinfo')),
    outputs: [path.join(dir, 'dist')], build: () => run([pnpm, 'run', 'build'], dir),
  });
}

const dist = (...parts: string[]) => path.join(app, 'dist', ...parts);
const appFiles = (...paths: string[]) => paths.flatMap((file) => filesIn(path.join(app, file)));
const inputsForMain = () => appFiles('src/main', 'src/contracts', 'src/features', 'src/themes/registry.ts', 'package.json', 'tsconfig.main.json', 'tsconfig.base.json');
const scriptPath = (name: string) => path.join(app, 'scripts', name + '.ts');
const runScript = (name: string) => run([scriptPath(name)]);
const featureDirectories = projectConfigs.map((config) => path.dirname(config))
  .filter((dir) => dir.startsWith(resolve('features') + path.sep));
const copyAssets = resolve('development/scripts/copy-feature-assets.mjs');
const cache = path.join(app, '.dev-app', 'build');
const manifest = path.join(cache, 'workspace-outputs.json');
const force = process.env['DIFM_DESKTOP_FRESH'] === '1';
const steps = [
  ...packageNames.map(packageStep),
  projectsStep({
    name: projects, configs: projectConfigs, manifest, dependencies: packageNames,
    inputs: () => [...shared(), copyAssets], assets: () => featureDirectories.flatMap(featureAssets),
    compile: () => exitCode([tsrs, '-b', solutionFile], root), copyAssets: () => run([copyAssets], root),
  }),
  buildStep({
    name: 'agent-plugins', inputs: () => [...filesIn(resolve('plugins/agent')), ...appFiles('src/plugin-hosts', 'package.json'), scriptPath('bundle-agent-plugins'), scriptPath('bundle-plugin-server')],
    outputs: [dist('agent-plugins')], dependencies: builtNames, build: () => runScript('bundle-agent-plugins'),
  }),
  buildStep({
    name: 'browser-companion',
    inputs: () => [scriptPath('bundle-browser-companion'),
      ...['apps/chrome-extension', 'apps/chrome-native-host', 'plugins/agent/browser-tab'].flatMap((dir) => filesIn(resolve(dir)))],
    outputs: [dist('browser-companion')], build: () => runScript('bundle-browser-companion'),
  }),
  buildStep({
    name: 'themes', inputs: () => [scriptPath('copy-themes'), ...appFiles('src/themes/difm')],
    outputs: [dist('themes', 'difm')], build: () => runScript('copy-themes'),
  }),
  buildStep({
    name: 'desktop-main', inputs: inputsForMain, dependencies: builtNames,
    outputs: [...['main', 'contracts', 'features'].map((dir) => dist(dir)), dist('themes', 'registry.js')],
    build: () => run([tsrs, '-p', 'tsconfig.main.json']),
  }),
  buildStep({
    name: 'preload', inputs: () => appFiles('src/preload', 'src/contracts', 'package.json', 'tsconfig.preload.json', 'tsconfig.base.json', 'scripts/build-preload.ts'),
    outputs: [dist('preload')], dependencies: [projects], build: () => runScript('build-preload'),
  }),
];

try {
  // Without its manifest the compile step trusts no earlier output.
  if (force) rmSync(manifest, { force: true });
  const rebuilt = await runDevBuild({ cache, steps, signal: controller.signal, force });
  console.info(rebuilt.length ? `[difm] Rebuilt: ${rebuilt.join(', ')}` : '[difm] Desktop build is up to date');
} finally {
  offStop();
}
