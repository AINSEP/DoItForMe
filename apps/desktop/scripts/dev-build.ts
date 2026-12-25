import { spawn } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';
import { filesIn, runDevBuild, type BuildStep } from './dev-build-cache.ts';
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
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');

function run(args: string[], cwd = app) {
  controller.signal.throwIfAborted();
  return new Promise<void>((done, reject) => {
    const child = spawn(process.execPath, args, { cwd, stdio: 'inherit', signal: controller.signal });
    let error: Error | undefined;
    child.once('error', (failure) => { error = failure; });
    child.once('close', (code, signal) => {
      if (error || code !== 0) reject(error ?? new Error(`${args.join(' ')} exited with ${signal ?? code}.`));
      else done();
    });
  });
}

const packageNames = ['pdf', 'mcp-oauth', 'memory', 'sheets', 'scheduler', 'notifications'];
const solutionFile = resolve('tsconfig.workspaces.json');
const solution = ts.readConfigFile(solutionFile, ts.sys.readFile);
if (solution.error) throw new Error(ts.flattenDiagnosticMessageText(solution.error.messageText, '\n'));
const references = (solution.config as { references: { path: string }[] }).references;
const shared = () => [
  ...['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.base.json', 'tsconfig.workspaces.json', '.npmrc'].map((file) => resolve(file)),
  ...['dev-build.ts', 'dev-build-cache.ts', 'dev-process.ts', 'dev-signals.ts'].map((file) => path.join(app, 'scripts', file)),
  ...filesIn(resolve('packages/storage')),
];
const typescript = /\.(?:[cm]?ts|tsx)$/u;
const workspaceDir = (config: string) => path.dirname(config);
const workspaceName = (config: string) => path.basename(workspaceDir(config));
const plainConfigs = packageNames.map((name) => resolve('packages', name, 'tsconfig.json'));
const compositeConfigs = references.map(({ path: entry }) => resolve(entry.endsWith('.json') ? entry : path.join(entry, 'tsconfig.json')));
const workspaceConfigs = [...plainConfigs, ...compositeConfigs];
const workspaceNames = workspaceConfigs.map(workspaceName);

function dependencies(config: string) {
  const manifest = JSON.parse(readFileSync(path.join(workspaceDir(config), 'package.json'), 'utf8')) as
    { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  return Object.keys({ ...manifest.dependencies, ...manifest.devDependencies })
    .filter((name) => name.startsWith('@difm/') && workspaceNames.includes(name.slice(6)))
    .map((name) => name.slice(6));
}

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

function projectInputs(dir: string, feature: boolean) {
  const source = path.join(dir, 'src') + path.sep;
  return filesIn(dir).filter((file) => !file.endsWith('.tsbuildinfo') &&
    (!feature || typescript.test(file) || !file.startsWith(source)));
}

function projectStep(config: string) {
  const dir = workspaceDir(config);
  const configFiles = new Set<string>();
  const project = ts.getParsedCommandLineOfConfigFile(config, {}, {
    ...ts.sys,
    readFile: (file) => {
      configFiles.add(file);
      return ts.sys.readFile(file);
    },
    onUnRecoverableConfigFileDiagnostic: (error) => { throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n')); },
  });
  if (!project) throw new Error(`Cannot read ${config}.`);
  const infoPath = ts.getTsBuildInfoEmitOutputFilePath(project.options);
  const info = infoPath && path.resolve(infoPath);
  const output = path.join(dir, 'dist');
  // TypeScript reports forward-slash paths even when Node uses Windows separators.
  if (!project.options.outDir || path.resolve(project.options.outDir) !== output) {
    throw new Error(`Expected the desktop workspace output in dist for ${config}.`);
  }
  const feature = dir.startsWith(resolve('features') + path.sep);
  const referenceNames = (project.projectReferences ?? []).map(({ path: reference }) => path.basename(
    reference.endsWith('.json') ? path.dirname(reference) : reference));
  const step = buildStep({
    name: workspaceName(config), dependencies: [...new Set([...dependencies(config), ...referenceNames])],
    inputs: () => [...configFiles, ...projectInputs(dir, feature)],
    outputs: [output, ...(info?.endsWith('.tsbuildinfo') && path.dirname(info) === dir ? [info] : [])],
    build: () => run(project.options.composite ? [tsc, '-p', config] : [pnpm, 'run', 'build'], dir),
  });
  // Feature assets share dist with TypeScript, but the asset copy owns those files.
  if (feature) {
    const outputs = step.outputs;
    step.outputs = () => {
      const copied = new Set(featureAssets(dir).map(({ target }) => target));
      return outputs().filter((file) => !copied.has(file));
    };
  }
  return step;
}

function featureAssets(dir: string) {
  const source = path.join(dir, 'src');
  return filesIn(source).filter((file) => !typescript.test(file)).map((file) => ({
    file, target: path.join(dir, 'dist', path.relative(source, file)),
  }));
}

function sortProjects(projects: BuildStep[]) {
  const sorted: BuildStep[] = [];
  const pending = new Set(projects);
  while (pending.size) {
    const ready = [...pending].filter(({ dependencies = [] }) => dependencies.every((name) => sorted.some((step) => step.name === name)));
    if (!ready.length) throw new Error('Circular desktop workspace build dependencies.');
    sorted.push(...ready);
    for (const project of ready) pending.delete(project);
  }
  return sorted;
}

const dist = (...parts: string[]) => path.join(app, 'dist', ...parts);
const appFiles = (...paths: string[]) => paths.flatMap((file) => filesIn(path.join(app, file)));
const inputsForMain = () => appFiles('src/main', 'src/contracts', 'src/features', 'package.json', 'tsconfig.main.json', 'tsconfig.base.json');
const scriptPath = (name: string) => path.join(app, 'scripts', name + '.ts');
const runScript = (name: string) => run([scriptPath(name)]);
const featureDirectories = compositeConfigs.map(workspaceDir).filter((dir) => dir.startsWith(resolve('features') + path.sep));
const assets = () => featureDirectories.flatMap(featureAssets);
const copyAssets = resolve('development/scripts/copy-feature-assets.mjs');
const steps = [
  ...sortProjects(workspaceConfigs.map(projectStep)),
  {
    name: 'feature-assets',
    inputs: () => [...shared(), copyAssets, ...assets().map(({ file }) => file)],
    outputs: () => assets().flatMap(({ target }) => filesIn(target)),
    run: () => run([copyAssets], root),
  },
  buildStep({
    name: 'agent-plugins', inputs: () => [...filesIn(resolve('plugins/agent')), ...appFiles('src/plugin-hosts', 'package.json'), scriptPath('bundle-agent-plugins')],
    outputs: [dist('agent-plugins')], dependencies: workspaceNames, build: () => runScript('bundle-agent-plugins'),
  }),
  buildStep({
    name: 'browser-companion',
    inputs: () => [scriptPath('bundle-browser-companion'),
      ...['apps/chrome-extension', 'apps/chrome-native-host', 'plugins/agent/browser-tab'].flatMap((dir) => filesIn(resolve(dir)))],
    outputs: [dist('browser-companion')], build: () => runScript('bundle-browser-companion'),
  }),
  buildStep({
    name: 'desktop-main', inputs: inputsForMain, dependencies: workspaceNames,
    outputs: ['main', 'contracts', 'features'].map((dir) => dist(dir)),
    build: () => run([tsc, '-p', 'tsconfig.main.json']),
  }),
  buildStep({
    name: 'preload', inputs: () => appFiles('src/preload', 'src/contracts', 'package.json', 'tsconfig.preload.json', 'tsconfig.base.json', 'scripts/build-preload.ts'),
    outputs: [dist('preload')], dependencies: ['contracts'], build: () => runScript('build-preload'),
  }),
];

try {
  const rebuilt = await runDevBuild({ cache: path.join(app, '.dev-app', 'build'), steps,
    signal: controller.signal, force: process.env['DIFM_DESKTOP_FRESH'] === '1' });
  console.info(rebuilt.length ? `[difm] Rebuilt: ${rebuilt.join(', ')}` : '[difm] Desktop build is up to date');
} finally {
  offStop();
}
