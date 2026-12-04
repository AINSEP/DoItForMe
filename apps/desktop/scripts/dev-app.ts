import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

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

function brandBundle({ bundle, icon, staging, name }: { bundle: string; icon: Buffer; staging: string; name: string }) {
  const contents = path.join(bundle, 'Contents');
  const plist = path.join(contents, 'Info.plist');
  const iconFile = 'difm.icns';
  for (const [key, value] of Object.entries({
    CFBundleName: name,
    CFBundleDisplayName: name,
    CFBundleIdentifier: 'ai.doitforme.dev',
    CFBundleIconFile: iconFile,
  })) {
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

  const { productName } = require(path.join(appRoot, 'package.json')) as { productName: string };
  const { version } = require('electron/package.json') as { version: string };
  const icon = readFileSync(path.join(appRoot, 'build', 'icon.png'));
  const cache = path.join(appRoot, '.dev-app');
  const generation = path.join(cache, `${version}-${createHash('sha256').update(icon).digest('hex')}`);
  const bundleName = `${productName}.app`;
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
    brandBundle({ bundle, icon, staging, name: productName });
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
