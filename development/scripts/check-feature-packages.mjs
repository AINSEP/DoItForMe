import { existsSync, globSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { isBuiltin } from 'node:module';
import { featureManifest } from './feature-template.mjs';
import { sourceEdges } from './lib/guard-edges.mjs';
import { nonproduction } from './lib/guard-source.mjs';
import { packageName, workspaces, workspaceDeclarations } from './lib/guard-workspaces.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const packages = workspaces(root);
const desktop = packages.find(({ kind }) => kind === 'app').manifest;
const graph = JSON.parse(readFileSync(path.join(root, 'tsconfig.workspaces.json'), 'utf8'));
const features = packages.filter(({ kind }) => kind === 'feature');
if (!features.length || !workspaceDeclarations(root, packages[0].manifest)?.includes('features/*')) {
  throw new Error('Declare feature workspaces in pnpm-workspace.yaml.');
}
function checkImports(dir, manifest) {
  const runtime = { ...manifest.dependencies, ...manifest.optionalDependencies, ...manifest.peerDependencies };
  for (const file of globSync(`${dir}/src/**/*.{ts,tsx,mts,cts}`, { cwd: root })) {
    for (const { specifier } of sourceEdges(file, readFileSync(path.join(root, file), 'utf8'))) {
      if (!specifier || /^[./#]/u.test(specifier) || isBuiltin(specifier)) continue;
      const name = packageName(specifier);
      if (name === manifest.name || Object.hasOwn(runtime, name)) continue;
      if (nonproduction.test(file) && Object.hasOwn(manifest.devDependencies ?? {}, name)) continue;
      throw new Error(`${file} imports ${name} without a declared dependency.`);
    }
  }
}

function checkFeature({ dir, manifest }) {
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
  checkImports(dir, manifest);
  if (desktop.dependencies[manifest.name] !== 'workspace:*' ||
      !graph.references.some((ref) => ref.path === `./${dir}/tsconfig.build.json`)) {
    throw new Error(`${dir} needs a desktop production dependency and an emitted workspace reference.`);
  }
}
// Every package is checked, even after one fails.
for (const feature of features) {
  try {
    checkFeature(feature);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
if (!process.exitCode) console.log(`Feature package conformance passed for ${features.length} workspace(s).`);
