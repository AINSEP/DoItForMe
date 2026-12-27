import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync, transformSync } from 'esbuild';
import { build } from 'vite';

const desktop = path.resolve(import.meta.dirname, '..');
const source = path.resolve(desktop, '../../plugins/agent');
const output = path.join(desktop, 'dist', 'agent-plugins');

type WidgetBuild = { runtime: { kind: string; entry?: string; sha256?: string } };
type PageBuild = { rendererKey: string; artifact?: string; artifactDigest?: string };
type ReviewedPages = Record<string, Record<string, string>>;
type SourceReview = Record<string, Record<string, { entry: string; sourceDigest: string }>>;
const reviewed = JSON.parse(readFileSync(path.join(source, 'reviewed-pages.json'), 'utf8')) as SourceReview;
const admitted: ReviewedPages = {};
type Manifest = { extensions?: { difm?: { ui?: { widgets?: WidgetBuild[]; pages?: PageBuild[] } } } };

async function buildScript(directory: string, entry: string) {
  if (!/^(?:[\w-]+\/)*[\w-]+\.js$/u.test(entry)) throw new Error('Invalid bundled UI entry.');
  const input = path.join(directory, entry.replace(/\.js$/u, '.tsx'));
  const result = await build({
    configFile: false, logLevel: 'warn', envDir: false, define: { 'process.env.NODE_ENV': '"production"' },
    oxc: { jsx: { runtime: 'automatic' } },
    build: { write: false, lib: { entry: input, name: 'Widget', formats: ['iife'] }, minify: true, target: 'chrome120' },
  });
  const bundle = Array.isArray(result) ? result[0] : result;
  if (!bundle || !('output' in bundle) || bundle.output.length !== 1) throw new Error('Bundle each contribution as a single script.');
  const chunk = bundle.output[0]!;
  if (chunk.type !== 'chunk') throw new Error('Missing contribution script.');
  return chunk.code;
}

function isTestEntry(name: string) {
  return name === '__tests__' || /[._-](?:test|spec)\./iu.test(name);
}

function copyRuntimeEntry(file: string) {
  return !isTestEntry(path.basename(file));
}

function checkScripts(directory: string) {
  for (const script of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (script.isFile() && script.name.endsWith('.mjs') && !script.parentPath.split(path.sep).includes('node_modules')) {
      execFileSync(process.execPath, ['--check', path.join(script.parentPath, script.name)], { stdio: 'inherit' });
    }
  }
}

function dependencyNotices(inputs: readonly string[]) {
  const packages = new Set<string>();
  for (const input of inputs) {
    const segments = path.resolve(desktop, input).split(path.sep);
    const index = segments.lastIndexOf('node_modules');
    if (index < 0) continue;
    const end = segments[index + 1]?.startsWith('@') ? index + 3 : index + 2;
    packages.add(segments.slice(0, end).join(path.sep));
  }
  return [...packages].sort().flatMap((root) => {
    const { name, version, license } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as
      { name: string; version: string; license?: string };
    const texts = readdirSync(root).filter((file) => /^(?:licen[cs]e|copying|notice)(?:\..+)?$/iu.test(file));
    return [`${name} ${version} (${license ?? 'see license'})`,
      ...texts.map((file) => readFileSync(path.join(root, file), 'utf8'))].join('\n');
  }).join('\n\n');
}

function bundlePackage({ from, to }: { from: string; to: string }) {
  const manifest = path.join(from, 'package.json');
  if (!existsSync(manifest)) return;
  const { main } = JSON.parse(readFileSync(manifest, 'utf8')) as { main?: string };
  if (!main || !/^[\w-]+\.mjs$/u.test(main)) throw new Error('Declare the plugin bundle entry in package.json.');
  const jsEntry = path.join(from, main);
  bundleEntry({ entry: existsSync(jsEntry) ? jsEntry : jsEntry.replace(/\.mjs$/u, '.mts'), outfile: path.join(to, main) });
}

function bundleEntry({ entry, outfile }: { entry: string; outfile: string }) {
  const { metafile } = buildSync({ absWorkingDir: desktop, entryPoints: [entry], outfile,
    bundle: true, platform: 'node', target: 'node22', format: 'esm', metafile: true,
    // Jini's media barrel exposes an optional native SQLite driver. The video server uses no SQLite store.
    external: ['better-sqlite3'],
    banner: { js: "import { createRequire as bundleRequire } from 'node:module'; const require = bundleRequire(import.meta.url);" },
  });
  const notices = dependencyNotices(Object.keys(metafile!.inputs));
  if (notices) writeFileSync(path.join(path.dirname(outfile), 'THIRD-PARTY-NOTICES.txt'), notices + '\n');
}

// Plugins written in TypeScript ship as checked ES modules beside their manifest.
function transpileModules(directory: string, target: string) {
  for (const script of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!script.isFile() || !script.name.endsWith('.mts') || script.name.endsWith('.d.mts')) continue;
    const input = path.join(script.parentPath, script.name);
    const relative = path.relative(directory, input);
    if (relative.split(path.sep).some((part) => part === 'node_modules' || isTestEntry(part))) continue;
    const outputFile = path.join(target, relative.replace(/\.mts$/u, '.mjs'));
    const { code } = transformSync(readFileSync(input, 'utf8'), { loader: 'ts', format: 'esm', target: 'node22', sourcefile: input });
    writeFileSync(outputFile, code);
    execFileSync(process.execPath, ['--check', outputFile], { stdio: 'inherit' });
  }
}

async function copyPlugin(name: string) {
  const directory = path.join(source, name);
  const target = path.join(output, name);
  if (!existsSync(path.join(directory, 'plugin.json'))) return;
  checkScripts(directory);
  cpSync(directory, target, { recursive: true, filter: (file) => copyRuntimeEntry(file) && path.basename(file) !== 'node_modules'
    && !file.endsWith('.mts') && (!file.endsWith('.tsx') || !file.startsWith(path.join(directory, 'ui') + path.sep)) });
  transpileModules(directory, target);
  bundlePackage({ from: directory, to: target });
  const manifestFile = path.join(target, 'plugin.json');
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) as Manifest;
  const ui = manifest.extensions?.difm?.ui;
  const widgets = ui?.widgets ?? [];
  await buildWidgets(widgets, directory, target);
  const reviewedPages = await buildReviewedPages(name, ui?.pages ?? [], directory, target);
  if (reviewedPages || widgets.length) writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
}

async function buildWidgets(widgets: WidgetBuild[], directory: string, target: string) {
  for (const { runtime } of widgets) {
    if (runtime.kind !== 'sandbox' || !runtime.entry || runtime.sha256) continue;
    const code = await buildScript(directory, runtime.entry);
    writeFileSync(path.join(target, runtime.entry), code);
    runtime.sha256 = createHash('sha256').update(code).digest('hex');
  }
}

async function buildReviewedPages(name: string, pages: PageBuild[], directory: string, target: string) {
  if (!Object.hasOwn(reviewed, name)) return false;
  const digests: Record<string, string> = {};
  for (const [rendererKey, { entry, sourceDigest }] of Object.entries(reviewed[name]!)) {
    const page = pages.find((candidate) => candidate.rendererKey === rendererKey && candidate.artifact === entry);
    if (!page) throw new Error(`The reviewed page ${name}/${rendererKey} is missing from the bundled manifest.`);
    const sourceFile = path.join(directory, entry.replace(/\.js$/u, '.tsx'));
    if (createHash('sha256').update(readFileSync(sourceFile)).digest('hex') !== sourceDigest) {
      throw new Error(`The source of ${name}/${rendererKey} changed and needs review.`);
    }
    const code = await buildScript(directory, entry);
    writeFileSync(path.join(target, entry), code);
    page.artifactDigest = createHash('sha256').update(code).digest('hex');
    digests[rendererKey] = page.artifactDigest;
  }
  admitted[name] = digests;
  return true;
}

rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
for (const entry of readdirSync(source, { withFileTypes: true })) {
  if (['catalog.json', 'skill-sources'].includes(entry.name)) {
    cpSync(path.join(source, entry.name), path.join(output, entry.name), { recursive: true, filter: copyRuntimeEntry });
  } else if (entry.isDirectory()) await copyPlugin(entry.name);
}

const higgsfield = path.dirname(fileURLToPath(import.meta.resolve('@jini-ai/agent-plugins/higgsfield-media')));
const higgsfieldTarget = path.join(output, 'higgsfield');
// Keep the existing desktop skill and its saved path.
cpSync(higgsfield, higgsfieldTarget, { recursive: true,
  filter: (file) => copyRuntimeEntry(file) && file !== path.join(higgsfield, 'skills/higgsfield-media') });
checkScripts(higgsfieldTarget);

// These plugins run Jini's published code. Our folder keeps only the manifest and the guidance.
for (const [name, manifest] of [
  ['telegram', import.meta.resolve('@jini-ai/agent-plugins/telegram')],
  ['discord', import.meta.resolve('@jini-ai/agent-plugins/discord')],
  ['whatsapp', import.meta.resolve('@jini-ai/agent-plugins/whatsapp')],
  ['slack', import.meta.resolve('@jini-ai/agent-plugins/slack')],
  ['signal', import.meta.resolve('@jini-ai/agent-plugins/signal')],
] as const) {
  const from = path.dirname(fileURLToPath(manifest));
  const target = path.join(output, name);
  cpSync(from, target, { recursive: true,
    filter: (file) => copyRuntimeEntry(file) && file !== path.join(from, 'plugin.json') && file !== path.join(from, 'skills') });
  checkScripts(target);
}

// Jini publishes these as host tools; the server that offers each one to the assistant is the desktop's own.
for (const name of ['web-search']) {
  bundleEntry({ entry: path.join(desktop, 'src', 'plugin-hosts', `${name}.mjs`), outfile: path.join(output, name, 'server.mjs') });
}

const engineAdapters = path.join(output, 'engine-adapters');
mkdirSync(engineAdapters);
transpileModules(path.join(source, 'antigravity'), engineAdapters);
transpileModules(path.join(source, 'codex'), engineAdapters);

writeFileSync(path.join(output, 'reviewed-pages.json'), JSON.stringify(admitted, null, 2));
