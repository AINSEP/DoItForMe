import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { featureManifest } from './feature-template.mjs';
import { workspaces, workspaceDeclarations } from './lib/guard-workspaces.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const packages = workspaces(root);
const desktop = packages.find(({ kind }) => kind === 'app').manifest;
const graph = JSON.parse(readFileSync(path.join(root, 'tsconfig.workspaces.json'), 'utf8'));
const features = packages.filter(({ kind }) => kind === 'feature');
if (!features.length || !workspaceDeclarations(root, packages[0].manifest)?.includes('features/*')) {
  throw new Error('Declare feature workspaces in pnpm-workspace.yaml.');
}
for (const { dir, manifest } of features) {
  const expected = featureManifest(path.basename(dir));
  if (!manifest || ['name', 'kind', 'private', 'type'].some((key) => manifest[key] !== expected[key])) {
    throw new Error(`${dir} is not a private ESM feature package.`);
  }
  if (Object.keys(manifest.exports ?? {}).sort().join() !== Object.keys(expected.exports).sort().join()) {
    throw new Error(`${dir} must have exactly the five feature exports.`);
  }
  for (const [key, conditions] of Object.entries(manifest.exports)) {
    if (JSON.stringify(conditions) !== JSON.stringify(expected.exports[key])) {
      throw new Error(`${dir} ${key} must use the standard source-first entry.`);
    }
    for (const target of Object.values(conditions)) {
      const file = path.join(root, dir, target);
      if (!existsSync(file) || !statSync(file).isFile()) throw new Error(`Missing ${file}`);
    }
  }
  if (desktop.dependencies[manifest.name] !== 'workspace:*' ||
      !graph.references.some((ref) => ref.path === `./${dir}/tsconfig.build.json`)) {
    throw new Error(`${dir} needs a desktop production dependency and an emitted workspace reference.`);
  }
}
console.log(`Feature package conformance passed for ${features.length} workspace(s).`);
