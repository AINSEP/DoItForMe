/** One cached step for all TypeScript reference projects: `tsrs -b` skips what did not change, this repairs what it cannot see. */
import { lstatSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { filesIn, fingerprint, type BuildStep } from './dev-build-cache.ts';

type Project = { dir: string; output: string; info: string; configFiles: string[]; emitted: string[] };
export type ProjectsOptions = {
  name: string;
  configs: string[];
  /** Where the fingerprints of the last complete compile live. */
  manifest: string;
  inputs: () => string[];
  /** Resolves with the compiler's exit code; rejects when it was killed or never started. */
  compile: () => Promise<number>;
  assets: () => string[];
  copyAssets: () => Promise<void>;
  dependencies?: string[];
};

const typescript = /\.(?:[cm]?ts|tsx)$/u;
const declaration = /\.d(?:\.[^./\\]+)?\.[cm]?ts$/u;

function readProject(config: string): Project {
  const configFiles = new Set<string>();
  const parsed = ts.getParsedCommandLineOfConfigFile(config, {}, {
    ...ts.sys,
    readFile: (file) => {
      configFiles.add(file);
      return ts.sys.readFile(file);
    },
    onUnRecoverableConfigFileDiagnostic: (error) => { throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n')); },
  });
  const info = parsed && ts.getTsBuildInfoEmitOutputFilePath(parsed.options);
  const dir = path.dirname(config);
  const output = path.join(dir, 'dist');
  // TypeScript reports forward-slash paths even when Node uses Windows separators.
  if (!parsed || !info || path.resolve(parsed.options.outDir ?? dir) !== output) {
    throw new Error(`Expected an incremental project that emits into dist: ${config}.`);
  }
  const emitted = parsed.fileNames.filter((file) => !declaration.test(file))
    .flatMap((file) => ts.getOutputFileNames(parsed, file, !ts.sys.useCaseSensitiveFileNames))
    .map((file) => path.resolve(file));
  return { dir, output, info: path.resolve(info), configFiles: [...configFiles], emitted };
}

export function featureAssets(dir: string) {
  const source = path.join(dir, 'src');
  return filesIn(source).filter((file) => !typescript.test(file))
    .map((file) => path.join(dir, 'dist', path.relative(source, file)));
}

function readManifest(file: string): Record<string, string> | undefined {
  try { return JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>; }
  catch (error) {
    if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

// `tsrs -b` never deletes what a removed or renamed source emitted, and the app could still load it.
function removeOrphans(projects: Project[], assets: string[]) {
  const wanted = new Set([...assets, ...projects.flatMap(({ emitted, info }) => [...emitted, info])]);
  for (const file of projects.flatMap(({ output }) => filesIn(output))) {
    if (!wanted.has(file)) rmSync(file, { force: true });
  }
}

/** `tsrs -b` trusts its build info over the files on disk, so drop it wherever they may disagree. */
function forgetDamaged(projects: Project[], known: Record<string, string> | undefined) {
  for (const { emitted, info } of projects) {
    // No manifest means never built, forced, or interrupted while writing: nothing on disk can be trusted.
    const damaged = !known || emitted.some((file) => known[file] !== undefined && known[file] !== fingerprint([file], false));
    if (damaged) rmSync(info, { force: true });
  }
}

function writeManifest(file: string, projects: Project[]) {
  const written = projects.flatMap(({ emitted }) => emitted).filter((output) => lstatSync(output, { throwIfNoEntry: false }));
  writeFileSync(file, JSON.stringify(Object.fromEntries(written.map((output) => [output, fingerprint([output], false)]))));
}

async function build(options: ProjectsOptions) {
  const projects = options.configs.map(readProject);
  const known = readManifest(options.manifest);
  rmSync(options.manifest, { force: true });
  removeOrphans(projects, options.assets());
  forgetDamaged(projects, known);
  const code = await options.compile();
  // A compiler that exited by itself left outputs matching its build info, even with type errors.
  writeManifest(options.manifest, projects);
  if (code !== 0) throw new Error(`TypeScript reported errors (exit ${code}).`);
  await options.copyAssets();
}

export function projectsStep(options: ProjectsOptions): BuildStep {
  const { name, configs, dependencies } = options;
  return {
    name, dependencies,
    inputs: () => [...options.inputs(), ...configs.map(readProject).flatMap(({ dir, configFiles }) =>
      [...configFiles, ...filesIn(dir).filter((file) => !file.endsWith('.tsbuildinfo'))])],
    outputs: () => configs.map(readProject).flatMap(({ output, info }) => [...filesIn(output), ...filesIn(info)]),
    run: () => build(options),
  };
}
