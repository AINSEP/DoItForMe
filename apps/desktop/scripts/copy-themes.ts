/** The theme folders are read from disk by the built main process, and tsrs only emits code. */
import { cpSync, rmSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export function copyThemes(desktop: string) {
  // The app build puts the main process in dist/main and the browser-mode build in dist/web/main, and each
  // reads the themes two folders up from there.
  for (const output of [path.join(desktop, 'dist', 'themes'), path.join(desktop, 'dist', 'web', 'themes')]) {
    // Only the copied theme: the compiled registry.js sits beside it, and the dev start does not recompile it.
    rmSync(path.join(output, 'difm'), { force: true, recursive: true });
    for (const file of ['manifest.json', 'theme.css']) {
      cpSync(path.join(desktop, 'src', 'themes', 'difm', file), path.join(output, 'difm', file));
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) copyThemes(path.resolve(import.meta.dirname, '..'));
