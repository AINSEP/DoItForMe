/** The theme folders are read from disk by the built main process, and tsrs only emits code. */
import { cpSync, rmSync } from 'node:fs';
import path from 'node:path';

const desktop = path.resolve(import.meta.dirname, '..');
const output = path.join(desktop, 'dist', 'themes');

rmSync(output, { force: true, recursive: true });
for (const file of ['manifest.json', 'theme.css']) {
  cpSync(path.join(desktop, 'src', 'themes', 'difm', file), path.join(output, 'difm', file));
}
