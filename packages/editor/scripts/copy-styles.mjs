import { copyFileSync } from 'node:fs';

copyFileSync(new URL('../src/editor.css', import.meta.url), new URL('../dist/editor.css', import.meta.url));
copyFileSync(new URL('../src/editor-defaults.css', import.meta.url), new URL('../dist/editor-defaults.css', import.meta.url));
