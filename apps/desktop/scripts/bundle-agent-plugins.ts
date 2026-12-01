import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';

const desktop = path.resolve(import.meta.dirname, '..');
const source = path.resolve(desktop, '../../plugins/agent');
const output = path.join(desktop, 'dist', 'agent-plugins');
mkdirSync(output, { recursive: true });
for (const entry of readdirSync(source, { withFileTypes: true })) {
  if (entry.isDirectory() || entry.name === 'catalog.json') {
    cpSync(path.join(source, entry.name), path.join(output, entry.name), { recursive: true });
  }
}
