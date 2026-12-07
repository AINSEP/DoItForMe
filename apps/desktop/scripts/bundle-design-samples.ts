import { cpSync } from 'node:fs';

const target = process.argv[2];
if (target !== 'desktop' && target !== 'web') throw new Error('Choose desktop or web for the design sample assets.');

// tsc does not copy HTML and CSS. Keep the assets next to samples.js in both hosts.
const dist = target === 'web' ? 'dist/web' : 'dist';
cpSync(new URL('../src/main/design/samples/', import.meta.url), new URL(`../${dist}/main/design/samples/`, import.meta.url), { recursive: true });
