import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const desktop = path.resolve(import.meta.dirname, '..');
const repo = path.resolve(desktop, '../..');
const output = path.join(desktop, 'dist', 'browser-companion');
const extension = path.join(output, 'chrome-extension');
const nativeHost = path.join(output, 'chrome-native-host');
const plugin = path.join(output, 'browser-tab');
const source = path.join(repo, 'plugins/agent/browser-tab');
const protocol = path.join(source, 'protocol.mjs');

function copyDirectory(name: string, destination: string) {
  for (const entry of readdirSync(path.join(repo, 'apps', name))) {
    if (entry !== 'README.md') cpSync(path.join(repo, 'apps', name, entry), path.join(destination, entry));
  }
}

rmSync(output, { force: true, recursive: true });
for (const directory of [extension, nativeHost, plugin]) mkdirSync(directory, { recursive: true });
copyDirectory('chrome-extension', extension);
copyDirectory('chrome-native-host', nativeHost);
for (const directory of [extension, nativeHost, plugin]) cpSync(protocol, path.join(directory, 'protocol.mjs'));
for (const directory of [nativeHost, plugin]) cpSync(path.join(source, 'socket-path.mjs'), path.join(directory, 'socket-path.mjs'));
for (const entry of ['bridge.mjs', 'provider.mjs', 'playwright.mjs', 'playwright-document.mjs', 'login-document.js', 'document-policy.js']) {
  cpSync(path.join(source, entry), path.join(plugin, entry));
}
for (const directory of [nativeHost, plugin]) cpSync(path.join(source, 'framing.mjs'), path.join(directory, 'framing.mjs'));

// Manifest V3 injects packaged classic scripts into an isolated world.
const contentPath = path.join(extension, 'content.js');
const definitions = readFileSync(protocol, 'utf8').replace(/^export /gmu, '');
const loginDocument = readFileSync(path.join(source, 'login-document.js'), 'utf8');
const documentPolicy = readFileSync(path.join(source, 'document-policy.js'), 'utf8');
writeFileSync(contentPath, `(() => {\n${definitions}\n${loginDocument}\n${documentPolicy}\n${readFileSync(contentPath, 'utf8')}\n})();\n`);
for (const directory of [extension, nativeHost, plugin]) {
  for (const file of readdirSync(directory).filter((name) => /\.m?js$/u.test(name))) {
    execFileSync(process.execPath, ['--check', path.join(directory, file)], { stdio: 'inherit' });
  }
}
