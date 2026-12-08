import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildProject, featureManifest, layers, sourceProject } from './feature-template.mjs';

const [name, ...args] = process.argv.slice(2);
if (!/^[a-z][a-z0-9]*(?:-[a-z][a-z0-9]*)*$/u.test(name ?? '') || args.length) {
  throw new Error('Usage: node development/scripts/scaffold-feature.mjs <feature-name>');
}

const root = path.resolve(import.meta.dirname, '../..');
const dir = path.join(root, 'features', name);
const desktop = JSON.parse(readFileSync(path.join(root, 'apps/desktop/package.json'), 'utf8'));
mkdirSync(dir); // Never overwrite an in-progress feature.
const write = (file, value) => writeFileSync(path.join(dir, file), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
write('package.json', {
  ...featureManifest(name),
  devDependencies: { '@types/node': desktop.devDependencies['@types/node'], '@types/react': desktop.devDependencies['@types/react'] },
});
write('tsconfig.build.json', buildProject);
write('tsconfig.json', sourceProject);
for (const layer of layers) {
  mkdirSync(path.join(dir, 'src', layer), { recursive: true });
  writeFileSync(path.join(dir, 'src', layer, 'index.ts'), 'export {};\n', { flag: 'wx' });
}
console.log(`Created features/${name}. Declare runtime imports in its manifest.\n`
  + 'Integrator: add the app production dependency, workspace build reference and one composition manifest bind.\n'
  + 'Update the pnpm lockfile and wire shell contributions, transport compatibility and parity only as needed.');
