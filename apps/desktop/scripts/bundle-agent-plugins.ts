import { cpSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const desktop = path.resolve(import.meta.dirname, '..');
const source = path.resolve(desktop, '../../plugins/agent');
const output = path.join(desktop, 'dist', 'agent-plugins');
mkdirSync(output, { recursive: true });
for (const id of ['apply-to-jobs', 'action-items']) {
  cpSync(path.join(source, id), path.join(output, id), { recursive: true });
}
