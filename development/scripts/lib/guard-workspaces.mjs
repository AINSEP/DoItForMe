import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire, isBuiltin } from 'node:module';
import path from 'node:path';
import ts from 'typescript';
import { parse } from 'yaml';

export const packageName = (specifier) => specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/');
export const posix = (file) => file.split(path.sep).join('/');
export const appRoot = 'apps/desktop';
export const dependencyGroups = ['dependencies', 'optionalDependencies', 'peerDependencies', 'devDependencies'];

export function workspaceDeclarations(root, manifest) {
  const file = path.join(root, 'pnpm-workspace.yaml');
  // Adoption capture can still scan the historical, pre-pnpm checkout.
  return existsSync(file) ? parse(readFileSync(file, 'utf8'))?.packages : manifest?.workspaces;
}

export function workspaces(root) {
  const paths = [appRoot];
  for (const group of ['packages', 'features', 'plugins/agent']) {
    const parent = path.join(root, group);
    if (!existsSync(parent)) continue;
    for (const entry of readdirSync(parent, { withFileTypes: true })) {
      if (entry.isDirectory()) paths.push(`${group}/${entry.name}`);
    }
  }
  return ['', ...paths.sort()].map((dir) => {
    const file = dir ? `${dir}/package.json` : 'package.json';
    const manifest = existsSync(path.join(root, file)) ? JSON.parse(readFileSync(path.join(root, file), 'utf8')) : null;
    const kind = dir.startsWith('features/') ? 'feature' : dir.startsWith('packages/') ? 'kernel'
      : dir === appRoot ? 'app' : dir ? 'plugin' : 'root';
    return { dir, file, manifest, name: manifest?.name, kind };
  });
}

export function workspaceOwner(workspaces, file) {
  if (!file || file.startsWith('../') || path.isAbsolute(file)) return undefined;
  return workspaces.find(({ dir }) => dir && file.startsWith(`${dir}/`)) ?? workspaces[0];
}

export const exportKey = (pkg, specifier) => pkg.name === specifier ? '.' : `.${specifier.slice(pkg.name.length)}`;
export function publicEntry(pkg, key) {
  const exports = pkg.manifest?.exports;
  if (typeof exports === 'string') return key === '.' ? exports : undefined;
  if (key === '.' && exports && Object.keys(exports).every((item) => !item.startsWith('.'))) return exports;
  return exports?.[key];
}

export function sourceCandidates(entry) {
  if (typeof entry === 'string') {
    const source = entry.replace(/^\.\/dist\//u, './src/').replace(/\.d\.([cm]?ts)$/u, '.$1');
    return source === entry ? [entry] : [source, entry];
  }
  if (!entry || typeof entry !== 'object') return [];
  const { '@difm/source': live, ...remaining } = entry;
  return [live, ...Object.values(remaining)].flatMap(sourceCandidates);
}

const ext = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.css'];
function localFile(candidate) {
  const tsVersion = candidate.replace(/\.([cm]?)js$/u, '.$1ts');
  const options = [tsVersion, candidate, ...ext.map((e) => candidate + e), ...ext.map((e) => path.join(candidate, `index${e}`))];
  return options.find((file) => existsSync(file) && statSync(file).isFile());
}

function configFor({ root, from, owner }) {
  if (owner.kind !== 'app') return path.join(root, owner.dir, 'tsconfig.json');
  const subpath = from.slice(owner.dir.length + 1);
  const project = /^(?:src\/(?:renderer|features\/[^/]+\/renderer)|vite\.config)/u.test(subpath) ? 'renderer'
    : subpath.startsWith('src/web-host/') ? 'web'
      : subpath.startsWith('src/preload/') ? 'preload' : subpath.startsWith('scripts/') ? 'scripts' : 'main';
  return path.join(root, owner.dir, `tsconfig.${project}.json`);
}

export function resolver(root, workspaces) {
  const compiler = new Map();
  const named = new Map(workspaces.filter(({ name }) => name).map((pkg) => [pkg.name, pkg]));
  const defaults = { moduleResolution: ts.ModuleResolutionKind.Bundler, module: ts.ModuleKind.ESNext, allowJs: true };
  const toRepo = (absolute) => posix(path.relative(root, absolute));
  function compilerOptions(from, owner) {
    const cfg = configFor({ root, from, owner });
    if (!compiler.has(cfg)) {
      const config = existsSync(cfg) ? ts.readConfigFile(cfg, ts.sys.readFile) : null;
      if (config?.error) throw new Error(`Cannot read tsconfig ${cfg}`);
      const options = config ? ts.convertCompilerOptionsFromJson(config.config.compilerOptions ?? {}, path.dirname(cfg)).options : {};
      // Parse extends and paths, without crawling source files for each config.
      const inherited = config ? ts.parseJsonConfigFileContent(config.config, { ...ts.sys, readDirectory: () => [] }, path.dirname(cfg)).options : {};
      const merged = { ...defaults, ...options, ...inherited };
      const cache = ts.createModuleResolutionCache(root, (file) => file, merged);
      compiler.set(cfg, { options: merged, cache });
    }
    return compiler.get(cfg);
  }
  return (from, raw) => {
    const specifier = raw.replace(/(?<!^)\?.*$/u, '').replace(/(?<!^)#.*$/u, '');
    const owner = workspaceOwner(workspaces, from);
    const workspace = named.get(packageName(specifier));
    if (workspace) {
      const entry = publicEntry(workspace, exportKey(workspace, specifier));
      const candidates = specifier === '@difm/editor/style.css' ? ['./src/editor.css'] : sourceCandidates(entry);
      const candidate = candidates.map((file) => localFile(path.resolve(root, workspace.dir, file))).find(Boolean);
      return { to: candidate ? toRepo(candidate) : undefined, workspace, entry, unresolved: !candidate };
    }
    if (isBuiltin(specifier) || /^(?:https?:|data:|blob:|\/\/)/u.test(specifier)) return {};
    const absolute = path.join(root, from);
    const { options, cache } = compilerOptions(from, owner);
    const byTs = ts.resolveModuleName(specifier, absolute, options, ts.sys, cache).resolvedModule?.resolvedFileName;
    if (byTs && !toRepo(byTs).includes('node_modules/')) return { to: toRepo(byTs) };
    // CSS, Vite query suffixes and root-relative renderer assets do not go through TypeScript.
    if (/^(?:\.|\/)/u.test(specifier)) {
      const guess = specifier.startsWith('/') ? path.join(root, appRoot, 'src/renderer', specifier) : path.resolve(path.dirname(absolute), specifier);
      const target = localFile(guess);
      return { to: target ? toRepo(target) : undefined, unresolved: !target };
    }
    if (byTs) return {};
    try { createRequire(absolute).resolve(specifier); return {}; }
    catch { return { unresolved: true }; }
  };
}
