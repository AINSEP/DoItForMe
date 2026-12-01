import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'vite';

const desktop = path.resolve(import.meta.dirname, '..');
const source = path.resolve(desktop, '../../plugins/agent');
const output = path.join(desktop, 'dist', 'agent-plugins');

type WidgetBuild = { runtime: { kind: string; entry?: string; sha256?: string } };
type Manifest = { extensions?: { difm?: { ui?: { widgets?: WidgetBuild[] } } } };

async function buildWidget(directory: string, entry: string) {
  if (!/^(?:[\w-]+\/)*[\w-]+\.js$/u.test(entry)) throw new Error('Invalid bundled widget entry.');
  const input = path.join(directory, entry.replace(/\.js$/u, '.tsx'));
  const result = await build({
    configFile: false, logLevel: 'warn', envDir: false, define: { 'process.env.NODE_ENV': '"production"' },
    oxc: { jsx: { runtime: 'automatic' } },
    build: { write: false, lib: { entry: input, name: 'Widget', formats: ['iife'] }, minify: true, target: 'chrome120' },
  });
  const bundle = Array.isArray(result) ? result[0] : result;
  if (!bundle || !('output' in bundle) || bundle.output.length !== 1) throw new Error('Bundle each widget as a single script.');
  const chunk = bundle.output[0]!;
  if (chunk.type !== 'chunk') throw new Error('Missing widget script.');
  return chunk.code;
}

async function copyPlugin(name: string) {
  const directory = path.join(source, name);
  const target = path.join(output, name);
  cpSync(directory, target, { recursive: true, filter: (file) => !file.endsWith('.tsx') || !file.startsWith(path.join(directory, 'ui') + path.sep) });
  const manifestFile = path.join(target, 'plugin.json');
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) as Manifest;
  const widgets = manifest.extensions?.difm?.ui?.widgets ?? [];
  for (const { runtime } of widgets) {
    if (runtime.kind !== 'sandbox' || !runtime.entry || runtime.sha256) continue;
    const code = await buildWidget(directory, runtime.entry);
    writeFileSync(path.join(target, runtime.entry), code);
    runtime.sha256 = createHash('sha256').update(code).digest('hex');
  }
  if (widgets.length) writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
}

rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
for (const entry of readdirSync(source, { withFileTypes: true })) {
  if (entry.isDirectory()) await copyPlugin(entry.name);
  else if (entry.name === 'catalog.json') cpSync(path.join(source, entry.name), path.join(output, entry.name));
}
