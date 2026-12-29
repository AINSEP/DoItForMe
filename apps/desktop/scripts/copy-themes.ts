/** The theme folders are read from disk by the built main process, and tsrs only emits code. */
import { cpSync, rmSync } from 'node:fs';
import path from 'node:path';

const desktop = path.resolve(import.meta.dirname, '..');
// The app build puts the main process in dist/main and the browser-mode build in dist/web/main, and each
// reads the themes two folders up from there.
for (const output of [path.join(desktop, 'dist', 'themes'), path.join(desktop, 'dist', 'web', 'themes')]) {
  rmSync(output, { force: true, recursive: true });
  for (const file of ['manifest.json', 'theme.css']) {
    cpSync(path.join(desktop, 'src', 'themes', 'difm', file), path.join(output, 'difm', file));
  }
}
