import { existsSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import path from 'node:path';
import ts from 'typescript';
import { finding, fingerprint, locate, nonproduction, parseSource, symbolAt } from './guard-source.mjs';
import { appRoot, dependencyGroups, exportKey, packageName, publicEntry, workspaceDeclarations, workspaceOwner } from './guard-workspaces.mjs';

const legacyFeature = /^apps\/desktop\/src\/features\/([^/]+)\/([^/]+)\//u;
const composition = `${appRoot}/src/main/composition`;
const allowedExports = new Set(['.', './adapters', './tools', './react', './testing']);
const driver = /^(?:electron(?:[-/]|$)|@jini-ai\/(?:node-adapters|desktop-host|agent-runtime|daemon|db|infra)(?:\/|$)|(?:sharp|playwright(?:-core)?|better-sqlite3|sqlite3|ws|pg|undici|node-fetch)(?:\/|$))/u;
const pureKernelEntry = /^(?:@difm\/(?:contracts|commands|memory)|@jini-ai\/(?:core|protocol|registry)|zod)(?:\/|$)/u;
const adapterLayer = /(?:^|\/)(?:adapters?|drivers?)(?:\/|\.[cm]?[jt]sx?$)/u;
const localCore = /\/src\/(?:core|rules|ports)(?:\/|\.[cm]?[jt]sx?$)/u;
const electron = /^(?:electron(?:[-/]|$)|@electron\/)/u;
const react = /^(?:react(?:-dom)?|@jini-ai\/ui(?:-kit)?)(?:\/|$)/u;
const sourceEntry = /^\.\/src\/[\w./-]+\.[cm]?[jt]sx?$/u;

function featureLayer(pkg, file) {
  if (pkg?.kind !== 'feature' || !file?.startsWith(`${pkg.dir}/src/`)) return undefined;
  const segment = file.slice(pkg.dir.length + 5).split(/[/.]/u)[0];
  return ['adapters', 'tools', 'react', 'testing'].includes(segment) ? segment : 'core';
}

function entryLayer(key) {
  return key === '.' ? 'core' : key.slice(2);
}

function manifestFinding(pkg, rule, key, message) {
  return finding(`boundary/${rule}`, pkg.file, key, { message });
}

function checkFeatureManifest({ pkg, workspaces, root, files }) {
  const rows = [];
  const add = (rule, key, message) => rows.push(manifestFinding(pkg, rule, key, message));
  const id = path.basename(pkg.dir);
  if (pkg.name !== `@difm/${id}` || pkg.manifest.kind !== 'feature' || pkg.manifest.private !== true) {
    add('feature-manifest', id, 'Feature manifests must be private @difm/<folder> packages with kind=feature.');
  }
  const declarations = workspaceDeclarations(root, workspaces[0].manifest);
  if (!(Array.isArray(declarations) && (declarations.includes('features/*') || declarations.includes(pkg.dir)))) {
    add('feature-workspace', id, 'Declare this feature in pnpm-workspace.yaml.');
  }
  const entries = pkg.manifest.exports;
  if (!entries || typeof entries !== 'object' || Array.isArray(entries) || !Object.hasOwn(entries, '.')) {
    add('feature-export', '.', 'Declare an explicit feature root export.');
  }
  for (const [key, entry] of Object.entries(entries ?? {})) {
    if (!allowedExports.has(key)) {
      add('feature-export', key, 'Only ., ./adapters, ./tools, ./react and ./testing are public.');
      continue;
    }
    const live = entry?.['@difm/source'];
    const liveFile = typeof live === 'string' ? path.posix.normalize(`${pkg.dir}/${live}`) : '';
    if (!sourceEntry.test(live ?? '') || featureLayer(pkg, liveFile) !== entryLayer(key) || !files.includes(liveFile)) {
      add('feature-export-source', key, 'Point @difm/source at a real source entry in the matching layer.');
    }
    const conditions = Object.keys(entry ?? {});
    const dts = entry?.types;
    const runtime = entry?.default;
    if (conditions.join(',') !== '@difm/source,types,default') {
      add('feature-export-conditions', key, 'List @difm/source, types and default in that order.');
    }
    if (typeof dts !== 'string' || !/^\.\/dist\/(?!.*\.\.\/).+\.d\.[cm]?ts$/u.test(dts) ||
        typeof runtime !== 'string' || !/^\.\/dist\/(?!.*\.\.\/).+\.[cm]?js$/u.test(runtime)) {
      add('feature-export-build', key, 'Provide both declaration and compiled JavaScript conditions under dist.');
    } else if (![dts, runtime].every((file) => existsSync(path.join(root, pkg.dir, file)))) {
      add('feature-export-build', key, 'Build the declared dist entries before the conformance gate.');
    }
  }
  const layers = new Set(files.map((file) => featureLayer(pkg, file)).filter(Boolean));
  for (const layer of layers) {
    if (layer !== 'core' && !Object.hasOwn(entries ?? {}, `./${layer}`)) {
      add('feature-export-layer', layer, 'Expose the implemented layer through its matching public subpath.');
    }
  }
  for (const group of dependencyGroups) {
    for (const [name, version] of Object.entries(pkg.manifest[group] ?? {})) {
      const alias = typeof version === 'string' && /^npm:((?:@[^/]+\/)?[^@]+)(?:@|$)/u.exec(version)?.[1];
      const target = workspaces.find((item) => item.name === (alias || name));
      if (/^(?:file|link):/u.test(version) || electron.test(alias || name) || target?.kind === 'app' || (target?.kind === 'feature' && target !== pkg)) {
        add('feature-dependency', `${group}:${name}`, 'A feature may not depend on Electron, the app or another feature.');
      } else if (group !== 'devDependencies' && (alias || name).startsWith('@difm/') && target?.kind !== 'kernel') {
        add('feature-dependency', `${group}:${name}`, 'DIFM dependencies of a feature must be horizontal packages.');
      }
    }
  }
  return rows;
}

export function packageFindings({ workspaces, root, files }) {
  const rows = [];
  const names = new Set();
  for (const pkg of workspaces) {
    if (pkg.kind === 'feature' && !pkg.manifest) {
      rows.push(manifestFinding(pkg, 'feature-manifest', pkg.dir, 'Add the feature package manifest.'));
    } else if (pkg.kind === 'feature') {
      rows.push(...checkFeatureManifest({ pkg, workspaces, root, files }));
    }
    if (!pkg.name) continue;
    if (names.has(pkg.name)) rows.push(manifestFinding(pkg, 'duplicate-workspace-name', pkg.name, 'Workspace package names must be unique.'));
    names.add(pkg.name);
  }
  return rows;
}

function layerAccess(from, to) {
  if (!to) return false;
  const local = legacyFeature.exec(from);
  const remote = legacyFeature.exec(to);
  if (remote && local?.[1] !== remote[1]) {
    return !/^index\.[cm]?[jt]sx?$/u.test(to.slice(remote[0].length));
  }
  return false;
}

function declared(source, specifier, file) {
  const name = packageName(specifier);
  if (name === source?.name) return true;
  return dependencyGroups.some((group) =>
    (group !== 'devDependencies' || nonproduction.test(file) || /(?:^|\/)scripts\/|^(?:evals|journeys)\//u.test(file)) &&
    Object.hasOwn(source?.manifest?.[group] ?? {}, name));
}

function coreDriver({ source, from, fromLayer, specifier, to }) {
  if (!(fromLayer === 'core' || localCore.test(from) || source?.name === '@difm/contracts')) return false;
  if (driver.test(specifier) || isBuiltin(specifier) || (to && adapterLayer.test(to))) return true;
  const bare = !/^(?:[./#]|@difm\/)/u.test(specifier);
  return fromLayer === 'core' && bare && !pureKernelEntry.test(specifier);
}

const rules = [
  ['undeclared-difm-dependency', ({ source, from, specifier }) => specifier.startsWith('@difm/') && !declared(source, specifier, from)],
  ['feature-to-feature', ({ source, target }) => source?.kind === 'feature' && target?.kind === 'feature' && source !== target],
  ['feature-to-app', ({ source, target }) => source?.kind === 'feature' && target?.kind === 'app'],
  ['feature-to-electron', ({ source, specifier }) => source?.kind === 'feature' && electron.test(specifier)],
  ['kernel-to-feature', ({ source, target }) => source?.kind === 'kernel' && target?.kind === 'feature'],
  ['kernel-to-app', ({ source, target }) => source?.kind === 'kernel' && target?.kind === 'app'],
  ['app-renderer-feature-layer', ({ from, target, specifier, toLayer }) =>
    /^apps\/desktop\/src\/(?:renderer|features\/[^/]+\/renderer)\//u.test(from) && target?.kind === 'feature' &&
    !['.', './react'].includes(exportKey(target, specifier)) && !['core', 'react'].includes(toLayer)],
  ['feature-adapter-owner', ({ source, target, from, specifier, toLayer }) =>
    target?.kind === 'feature' && (toLayer === 'adapters' || exportKey(target, specifier) === './adapters') && source !== target &&
    source?.kind === 'app' && !from.startsWith(`${composition}/`) && !nonproduction.test(from)],
  ['package-public-entry', ({ source, target, specifier }) => Boolean(target?.name && ['feature', 'kernel'].includes(target.kind) &&
    ((source !== target && packageName(specifier) !== target.name) ||
      (packageName(specifier) === target.name && !publicEntry(target, exportKey(target, specifier)))))],
  ['legacy-feature-public-entry', ({ from, to }) => layerAccess(from, to)],
  ['legacy-feature-to-feature', ({ from, to }) => {
    const left = legacyFeature.exec(from);
    const right = to && legacyFeature.exec(to);
    return left && right && left[1] !== right[1];
  }],
  ['legacy-feature-to-app-private', ({ from, to }) =>
    legacyFeature.test(from) && to && /^apps\/desktop\/src\/(?:main|preload|renderer\/(?!shared\/)|web-host)\//u.test(to)],
  ['production-to-testing', ({ from, to, specifier }) => !nonproduction.test(from) &&
    ((to && nonproduction.test(to)) || /\/testing(?:\/|$)/u.test(specifier))],
  ['react-to-adapters', ({ from, to, fromLayer, toLayer }) => (fromLayer === 'react' || /\/src\/react\//u.test(from)) &&
    (toLayer === 'adapters' || (to && adapterLayer.test(to)))],
  ['react-to-driver', ({ fromLayer, specifier }) => fromLayer === 'react' && (driver.test(specifier) || isBuiltin(specifier))],
  ['feature-io-outside-adapters', ({ fromLayer, specifier }) => ['tools', 'react'].includes(fromLayer) &&
    /^(?:sharp|file-type|tesseract\.js|@tesseract\.js-data\/[^/]+|pg|sqlite3|better-sqlite3|node-fetch|undici)(?:\/|$)/u.test(specifier)],
  ['core-to-driver', coreDriver],
  ['core-to-feature-ui-or-tools', ({ source, target, fromLayer, toLayer }) =>
    fromLayer === 'core' && source === target && ['react', 'tools', 'testing'].includes(toLayer)],
  // Jini's sortable order entry is DOM-free and shared by the sidebar renderer and command registry.
  ['contracts-impure', ({ source, target, from, to, specifier }) =>
    (source?.name === '@difm/contracts' || from.startsWith(`${appRoot}/src/contracts/`)) &&
    (target?.kind === 'feature' || target?.kind === 'plugin' || ((source !== target && target?.kind === 'app') || (to && legacyFeature.test(to)) ||
        (to && /^apps\/desktop\/src\/(?:main|renderer|preload|web-host)\//u.test(to))) ||
      (specifier !== '@jini-ai/ui/sortable' && react.test(specifier)) || driver.test(specifier) || isBuiltin(specifier))],
  ['core-to-plugin', ({ source, target, from, to, kind }) =>
    target?.kind === 'plugin' && source?.kind !== 'plugin' && kind !== 'plugin-loader' &&
    !from.startsWith(`${appRoot}/scripts/`) && !nonproduction.test(from) && Boolean(to || target.name)],
  ['sibling-source', ({ to }) => to?.startsWith('../')],
];

export function boundaryFindings(edge, workspaces) {
  const source = workspaceOwner(workspaces, edge.from);
  const target = edge.workspace ?? (edge.to ? workspaceOwner(workspaces, edge.to) : undefined);
  const input = { ...edge, source, target, fromLayer: featureLayer(source, edge.from), toLayer: featureLayer(target, edge.to) };
  return rules.filter(([, violates]) => violates(input)).map(([name]) => edgeFinding(name, edge));
}

export function edgeFinding(rule, edge) {
  const { from, to, specifier, line, column, kind } = edge;
  return finding(`boundary/${rule}`, from, `${kind}:${specifier}`, {
    related: to ? [to] : [], line, column, message: `${specifier}${to ? ` → ${to}` : ''}`,
  });
}

function importSlice(node) {
  if (!ts.isImportDeclaration(node) || !ts.isStringLiteralLike(node.moduleSpecifier) || node.importClause?.isTypeOnly) return;
  const match = /^\.\/slices\/([^/.]+)(?:\.[cm]?[jt]s)?$/u.exec(node.moduleSpecifier.text);
  const named = node.importClause?.namedBindings;
  if (!match || !named || !ts.isNamedImports(named)) return;
  return { id: match[1], imports: named.elements.filter((el) => !el.isTypeOnly).map((el) => ({
    original: (el.propertyName ?? el.name).text, local: el.name.text,
  })) };
}

function exportsBinder(ast, name) {
  return ast.statements.some((node) => {
    if (ts.isFunctionDeclaration(node) && node.body && node.name?.text === name) {
      return node.modifiers?.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword);
    }
    if (ts.isVariableStatement(node) && node.modifiers?.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword)) {
      return node.declarationList.declarations.some((decl) => decl.name.getText(ast) === name && decl.initializer &&
        (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer)));
    }
    return false;
  });
}

function unwrap(node) {
  while (node && (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node))) {
    node = node.expression;
  }
  return node;
}

function registeredBinds(ast, names) {
  const counts = new Map();
  function record(node) {
    const current = unwrap(node);
    if (!current) return;
    if (ts.isIdentifier(current) && names.has(current.text)) counts.set(current.text, (counts.get(current.text) ?? 0) + 1);
    if (ts.isArrayLiteralExpression(current)) current.elements.forEach(record);
    if (ts.isObjectLiteralExpression(current)) {
      for (const prop of current.properties) {
        if (ts.isPropertyAssignment(prop)) record(prop.initializer);
        if (ts.isShorthandPropertyAssignment(prop)) record(prop.name);
      }
    }
  }
  for (const node of ast.statements) {
    if (!ts.isVariableStatement(node) || !node.modifiers?.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword)) continue;
    for (const decl of node.declarationList.declarations) record(decl.initializer);
  }
  return counts;
}

function mountsManifest(file, files, read) {
  if (!files.includes(file)) return false;
  const ast = parseSource(file, read(file));
  const names = new Set(ast.statements.flatMap((node) => {
    if (!ts.isImportDeclaration(node) || !/^\.\/manifest(?:\.[cm]?[jt]s)?$/u.test(node.moduleSpecifier.text) ||
      node.importClause?.isTypeOnly) return [];
    const { name, namedBindings } = node.importClause ?? {};
    return [name?.text, ...(namedBindings && ts.isNamedImports(namedBindings)
      ? namedBindings.elements.filter((entry) => !entry.isTypeOnly).map((entry) => entry.name.text) : [])].filter(Boolean);
  }));
  let used = false;
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return;
    if (ts.isIdentifier(node) && names.has(node.text)) used = true;
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return used;
}

export function bindFindings({ workspaces, files, read }) {
  const features = workspaces.filter(({ kind, manifest }) => kind === 'feature' && manifest);
  if (!features.length) return [];
  const manifest = `${composition}/manifest.ts`;
  const index = `${composition}/index.ts`;
  const ast = parseSource(manifest, files.includes(manifest) ? read(manifest) : '');
  const imported = ast.statements.map(importSlice).filter(Boolean);
  const counts = registeredBinds(ast, new Set(imported.flatMap(({ imports }) => imports.map(({ local }) => local))));
  const rows = features.flatMap((pkg) => {
    const id = path.basename(pkg.dir);
    const bind = `bind${id.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('')}`;
    const file = `${composition}/slices/${id}.ts`;
    const registrations = imported.filter((entry) => entry.id === id).flatMap((entry) => entry.imports).filter(({ original }) => original === bind);
    const valid = files.includes(file) && exportsBinder(parseSource(file, read(file)), bind) &&
      registrations.length === 1 && counts.get(registrations[0].local) === 1;
    return valid ? [] : [finding('boundary/bind-completeness', manifest, id, {
      related: [file], message: `Export ${bind} from its slice file, then list its imported function once in the exported composition manifest.`,
    })];
  });
  if (!mountsManifest(index, files, read)) rows.push(finding('boundary/mount-manifest', index, 'manifest', {
    related: [manifest], message: 'Import and consume the shared slice manifest in composition/index.ts.',
  }));
  return rows;
}

const ambientIO = new Set(['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'Worker', 'SharedWorker', 'BroadcastChannel',
  'localStorage', 'sessionStorage', 'indexedDB', 'navigator', 'document', 'process', 'Bun', 'Deno']);

export function coreFindings({ workspaces, files, read }) {
  const rows = [];
  for (const file of files) {
    const owner = workspaceOwner(workspaces, file);
    if (nonproduction.test(file) || !/\.[cm]?[jt]sx?$/u.test(file) ||
      (featureLayer(owner, file) !== 'core' && owner?.name !== '@difm/contracts')) continue;
    const ast = parseSource(file, read(file));
    function visit(node) {
      if (ts.isTypeNode(node) || ts.isImportDeclaration(node)) return;
      const call = (ts.isCallExpression(node) || ts.isNewExpression(node)) && node.expression;
      const name = call && ts.isIdentifier(call) ? call.text : undefined;
      const object = ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) ? node.expression.getText(ast) : undefined;
      const member = ts.isPropertyAccessExpression(node) ? node.name.text
        : ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : undefined;
      const use = ambientIO.has(name) || ambientIO.has(object) || (['globalThis', 'window', 'self'].includes(object) && ambientIO.has(member));
      if (use) rows.push(finding('boundary/core-ambient-io', file, JSON.stringify([symbolAt(node), fingerprint(node.getText(ast))]), {
        ...locate(ast, node.getStart(ast)), message: 'Take I/O as an injected port and implement it in an adapter.',
      }));
      ts.forEachChild(node, visit);
    }
    visit(ast);
  }
  return rows;
}
