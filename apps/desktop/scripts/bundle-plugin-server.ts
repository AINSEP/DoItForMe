import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';

const desktop = path.resolve(import.meta.dirname, '..');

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

export function bundleEntry({ entry, outfile }: { entry: string; outfile: string }) {
  const { metafile } = buildSync({ absWorkingDir: desktop, entryPoints: [entry], outfile,
    bundle: true, platform: 'node', target: 'node22', format: 'esm', metafile: true,
    // Jini's media barrel exposes an optional native SQLite driver. The video server uses no SQLite store.
    external: ['better-sqlite3'],
    banner: { js: "import { createRequire as bundleRequire } from 'node:module'; const require = bundleRequire(import.meta.url);" },
  });
  const notices = dependencyNotices(Object.keys(metafile!.inputs));
  if (notices) writeFileSync(path.join(path.dirname(outfile), 'THIRD-PARTY-NOTICES.txt'), notices + '\n');
}

/** A plugin that only declares tools gets the desktop's shared server, bundled whole so the packaged plugin runs on its own. */
export function bundleTools(tools: string, to: string) {
  const host = path.join(desktop, 'src', 'plugin-hosts', 'serve-tools.mjs');
  const entry = path.join(to, 'server-entry.mjs');
  writeFileSync(entry, `import { serveTools } from ${JSON.stringify(host)};\nimport * as plugin from ${JSON.stringify(tools)};\nawait serveTools(plugin);\n`);
  bundleEntry({ entry, outfile: path.join(to, 'server.mjs') });
  rmSync(entry);
}
