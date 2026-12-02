import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';

const desktop = path.resolve(import.meta.dirname, '..');
const source = path.resolve(desktop, '../../plugins/agent');
const output = path.join(desktop, 'dist', 'agent-plugins');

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
  const entry = path.join(from, main);
  const { metafile } = buildSync({ absWorkingDir: desktop, entryPoints: [entry], outfile: path.join(to, main),
    bundle: true, platform: 'node', target: 'node22', format: 'esm', metafile: true,
    banner: { js: "import { createRequire as bundleRequire } from 'node:module'; const require = bundleRequire(import.meta.url);" },
  });
  const notices = dependencyNotices(Object.keys(metafile!.inputs));
  if (notices) writeFileSync(path.join(to, 'THIRD-PARTY-NOTICES.txt'), notices + '\n');
}

mkdirSync(output, { recursive: true });
for (const entry of readdirSync(source, { withFileTypes: true })) {
  const directory = path.join(source, entry.name);
  if (entry.name === 'catalog.json') cpSync(directory, path.join(output, entry.name));
  if (entry.isDirectory() && existsSync(path.join(directory, 'plugin.json'))) {
    for (const script of readdirSync(directory, { recursive: true, withFileTypes: true })) {
      if (script.isDirectory() && script.name === 'node_modules') continue;
      if (script.isFile() && script.name.endsWith('.mjs') && !script.parentPath.split(path.sep).includes('node_modules')) {
        execFileSync(process.execPath, ['--check', path.join(script.parentPath, script.name)], { stdio: 'inherit' });
      }
    }
    const to = path.join(output, entry.name);
    cpSync(directory, to, { recursive: true, filter: (file) => path.basename(file) !== 'node_modules' });
    bundlePackage({ from: directory, to });
  }
}
