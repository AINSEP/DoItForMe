import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parse } from 'yaml';
import appMetadata from '../package.json' with { type: 'json' };

const require = createRequire(import.meta.url);
const iconSlots = [
  ['icon_16x16.png', '16'], ['icon_16x16@2x.png', '32'],
  ['icon_32x32.png', '32'], ['icon_32x32@2x.png', '64'],
  ['icon_128x128.png', '128'], ['icon_128x128@2x.png', '256'],
  ['icon_256x256.png', '256'], ['icon_256x256@2x.png', '512'],
  ['icon_512x512.png', '512'], ['icon_512x512@2x.png', '1024'],
] as const;

function macTool(command: string, args: string[]) {
  execFileSync(command, args, { stdio: ['ignore', 'ignore', 'pipe'] });
}

const iconFile = 'difm.icns';

/** The dev copy's Info.plist: its own name and id, plus the permission wording the packaged app ships. */
export function devPlist(appRoot: string): Record<string, string> {
  const builder = parse(readFileSync(path.join(appRoot, 'electron-builder.yml'), 'utf8')) as { mac: { extendInfo: Record<string, string> } };
  return {
    ...builder.mac.extendInfo,
    CFBundleName: appMetadata.productName,
    CFBundleDisplayName: appMetadata.productName,
    CFBundleIdentifier: 'ai.doitforme.dev',
    CFBundleIconFile: iconFile,
  };
}

/** Names the cached bundle after everything written into it, so a change builds a new one. */
export function devGeneration({ version, icon, info }: { version: string; icon: Buffer; info: Record<string, string> }) {
  return `${version}-${createHash('sha256').update(icon).update(JSON.stringify(info)).digest('hex')}`;
}

function brandBundle({ bundle, icon, staging, info }: { bundle: string; icon: Buffer; staging: string; info: Record<string, string> }) {
  const contents = path.join(bundle, 'Contents');
  const plist = path.join(contents, 'Info.plist');
  for (const [key, value] of Object.entries(info)) {
    macTool('/usr/bin/plutil', ['-replace', key, '-string', value, plist]);
  }

  const source = path.join(staging, 'icon.png');
  const iconset = path.join(staging, 'difm.iconset');
  writeFileSync(source, icon);
  mkdirSync(iconset);
  for (const [filename, size] of iconSlots) {
    macTool('/usr/bin/sips', ['-z', size, size, source, '--out', path.join(iconset, filename)]);
  }
  macTool('/usr/bin/iconutil', ['-c', 'icns', iconset, '-o', path.join(contents, 'Resources', iconFile)]);
  macTool('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', bundle]);
}

export function devElectronPath(appRoot: string): string {
  const electron = require('electron') as string;
  if (process.platform !== 'darwin') return electron;

  const { version } = require('electron/package.json') as { version: string };
  const icon = readFileSync(path.join(appRoot, 'build', 'icon.png'));
  const info = devPlist(appRoot);
  const cache = path.join(appRoot, '.dev-app');
  const generation = path.join(cache, devGeneration({ version, icon, info }));
  const bundleName = `${appMetadata.productName}.app`;
  // Electron uses the executable basename to decide whether this is a packaged app.
  const executable = path.join('Contents', 'MacOS', path.basename(electron));
  const cachedBinary = path.join(generation, bundleName, executable);
  if (existsSync(cachedBinary)) return cachedBinary;

  mkdirSync(cache, { recursive: true });
  const staging = mkdtempSync(path.join(cache, '.prepare-'));
  try {
    const ready = path.join(staging, 'ready');
    mkdirSync(ready);
    const bundle = path.join(ready, bundleName);
    macTool('/bin/cp', ['-cR', path.resolve(electron, '../../..'), bundle]);
    brandBundle({ bundle, icon, staging, info });
    try { renameSync(ready, generation); }
    catch (error) {
      // Another launch can publish the same complete bundle while this one is signing.
      if (!existsSync(cachedBinary)) throw error;
    }
    return cachedBinary;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
