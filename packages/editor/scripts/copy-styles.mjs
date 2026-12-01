import { copyFileSync } from 'node:fs';

copyFileSync(new URL('../src/editor.css', import.meta.url), new URL('../dist/editor.css', import.meta.url));
