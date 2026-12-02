import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';

const desktop = path.resolve(import.meta.dirname, '..');
const source = path.resolve(desktop, '../../plugins/agent');
const output = path.join(desktop, 'dist', 'agent-plugins');
mkdirSync(output, { recursive: true });
for (const entry of readdirSync(source, { withFileTypes: true })) {
  const directory = path.join(source, entry.name);
  if (['catalog.json', 'skill-sources'].includes(entry.name)) cpSync(directory, path.join(output, entry.name), { recursive: true });
  if (entry.isDirectory() && existsSync(path.join(directory, 'plugin.json'))) {
    for (const script of readdirSync(directory, { recursive: true, withFileTypes: true })) {
      if (script.isFile() && script.name.endsWith('.mjs')) {
        execFileSync(process.execPath, ['--check', path.join(script.parentPath, script.name)], { stdio: 'inherit' });
      }
    }
    cpSync(directory, path.join(output, entry.name), { recursive: true });
  }
}
