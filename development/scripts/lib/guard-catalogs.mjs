import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';
import { locate, parseSource } from './guard-source.mjs';
import { posix, resolver, workspaces } from './guard-workspaces.mjs';

const dictionaries = 'apps/desktop/src/renderer/i18n/dictionaries.ts';
const optionalLocales = 'apps/desktop/src/renderer/composition/optional-plugin-locales.ts';
const pluginLocalePath = /^\.\.\/\.\.\/\.\.\/\.\.\/\.\.\/plugins\/agent\/[\w-]+\/src\/react\/[\w-]+-i18n\.ts$/u;
const derivedCatalog = /^Object\.fromEntries\(Object\.keys\(([\w$]+)\)\.map\(\((\w+)\) => \[\2, (?:([\w$]+)\.get\(\2\) \?\? )?\2\]\)\)$/u;

export function placeholders(text) {
  return [...new Set([...text.matchAll(/\{(\w+)\}/gu)].map(([, name]) => name))].sort();
}

function propertyName(node) {
  return ts.isIdentifier(node) || ts.isStringLiteralLike(node) || ts.isNumericLiteral(node) ? node.text : undefined;
}

function importFile(root, resolve, file, specifier) {
  if (!specifier.startsWith('.')) {
    const workspace = !file.includes('/node_modules/') && resolve(file, specifier).to;
    return workspace ? path.resolve(root, workspace) : createRequire(path.resolve(root, file)).resolve(specifier);
  }
  const base = path.resolve(root, path.dirname(file), specifier);
  const translated = base.replace(/\.js$/u, '.ts');
  const target = [base, translated, `${base}.ts`, `${base}.js`, path.join(base, 'index.ts'), path.join(base, 'index.js')].find((name) => existsSync(name));
  if (!target) throw new Error(`Cannot resolve catalog import ${specifier} from ${file}.`);
  return target;
}

function declarations(sf) {
  const result = new Map();
  for (const statement of sf.statements) {
    if (ts.isVariableStatement(statement)) {
      const exported = statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
      for (const { name, initializer } of statement.declarationList.declarations) {
        if (ts.isIdentifier(name) && initializer) result.set(name.text, { node: initializer, exported });
      }
    } else if (ts.isImportDeclaration(statement)) {
      const bindings = statement.importClause?.namedBindings;
      if (!statement.importClause?.isTypeOnly && bindings && ts.isNamedImports(bindings) && ts.isStringLiteralLike(statement.moduleSpecifier)) {
        for (const element of bindings.elements) if (!element.isTypeOnly) result.set(element.name.text, {
          imported: (element.propertyName ?? element.name).text, specifier: statement.moduleSpecifier.text,
        });
      }
    }
  }
  return result;
}

// Interpret the small static catalog vocabulary without loading renderer or plugin code.
function catalogReader(root) {
  const cache = new Map();
  const resolve = resolver(root, workspaces(root));
  function load(absolute) {
    if (!cache.has(absolute)) {
      const file = posix(path.relative(root, absolute));
      const sf = parseSource(file, readFileSync(absolute, 'utf8'));
      cache.set(absolute, { file, sf, definitions: declarations(sf), active: new Set(), values: new Map() });
    }
    return cache.get(absolute);
  }
  const imported = (mod, specifier) => load(importFile(root, resolve, mod.file, specifier));
  function exported(mod, name, seen = new Set()) {
    if (seen.has(mod)) return;
    seen.add(mod);
    if (mod.definitions.get(name)?.exported) return reference(mod, name);
    for (const statement of mod.sf.statements) {
      if (!ts.isExportDeclaration(statement) || statement.isTypeOnly) continue;
      const clause = statement.exportClause;
      const spec = statement.moduleSpecifier?.text;
      if (clause && ts.isNamedExports(clause)) {
        const match = clause.elements.find((element) => element.name.text === name && !element.isTypeOnly);
        if (match) return spec ? exported(imported(mod, spec), (match.propertyName ?? match.name).text, seen)
          : reference(mod, (match.propertyName ?? match.name).text);
      } else if (!clause && spec) {
        const value = exported(imported(mod, spec), name, seen);
        if (value !== undefined) return value;
      }
    }
  }
  function reference(mod, name) {
    if (mod.values.has(name)) return mod.values.get(name);
    if (mod.active.has(name)) throw new Error(`Cyclic catalog declaration ${mod.file}#${name}.`);
    const def = mod.definitions.get(name);
    if (!def) return;
    mod.active.add(name);
    const value = def.node ? evaluate(mod, def.node) : exported(imported(mod, def.specifier), def.imported);
    mod.active.delete(name);
    mod.values.set(name, value);
    return value;
  }
  function object(mod, node) {
    const entries = new Map();
    for (const prop of node.properties) {
      if (ts.isSpreadAssignment(prop)) {
        const spread = evaluate(mod, prop.expression);
        if (!spread?.entries) fail(mod, prop);
        for (const [key, value] of spread.entries) entries.set(key, value);
      } else if (ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) {
        const key = ts.isComputedPropertyName(prop.name)
          ? evaluate(mod, prop.name.expression)?.text : propertyName(prop.name);
        const value = ts.isPropertyAssignment(prop) ? evaluate(mod, prop.initializer) : reference(mod, key);
        if (typeof key !== 'string' || value === undefined) fail(mod, prop);
        entries.set(key, value);
      } else fail(mod, prop);
    }
    return { entries };
  }
  function optionalLocale(mod, node) {
    if (mod.file !== optionalLocales || !ts.isIdentifier(node.expression)) return;
    const glob = mod.definitions.get(node.expression.text)?.node;
    if (!glob || !ts.isCallExpression(glob) || glob.expression.getText(mod.sf) !== 'import.meta.glob') return;
    const [file, options] = glob.arguments;
    const specifier = node.argumentExpression.text;
    if (!file || !ts.isStringLiteralLike(file) || file.text !== specifier || !pluginLocalePath.test(specifier) ||
        !options || !ts.isObjectLiteralExpression(options)) return;
    const props = new Map(options.properties.filter(ts.isPropertyAssignment).map(({ name, initializer }) => [propertyName(name), initializer]));
    const name = props.get('import');
    if (props.get('eager')?.kind !== ts.SyntaxKind.TrueKeyword || !name || !ts.isStringLiteralLike(name)) return;
    const pluginRoot = path.resolve(root, path.dirname(mod.file), specifier, '../../..');
    if (!existsSync(path.join(pluginRoot, 'plugin.json'))) return { entries: new Map() };
    return exported(imported(mod, specifier), name.text);
  }
  function evaluate(mod, node) {
    if (ts.isStringLiteralLike(node)) return { text: node.text, file: mod.file, ...locate(mod.sf, node.getStart(mod.sf)) };
    if (ts.isObjectLiteralExpression(node)) return object(mod, node);
    if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node)) return evaluate(mod, node.expression);
    if (ts.isIdentifier(node)) return reference(mod, node.text);
    if (ts.isPropertyAccessExpression(node)) return evaluate(mod, node.expression)?.entries?.get(node.name.text);
    if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
      const optional = optionalLocale(mod, node);
      if (optional) return optional;
      const value = evaluate(mod, node.expression)?.entries?.get(node.argumentExpression.text);
      if (value !== undefined) return value;
      fail(mod, node);
    }
    if (ts.isCallExpression(node) && node.expression.getText() === 'mergeCatalogs') {
      const entries = new Map();
      for (const arg of node.arguments) {
        const catalog = evaluate(mod, arg);
        if (!catalog?.entries) fail(mod, arg);
        for (const [key, value] of catalog.entries) entries.set(key, value);
      }
      return { entries };
    }
    if (ts.isNewExpression(node) && node.expression.getText(mod.sf) === 'Map') {
      const pairs = node.arguments?.[0];
      if (!pairs || !ts.isArrayLiteralExpression(pairs)) fail(mod, node);
      const entries = new Map();
      for (const pair of pairs.elements) {
        if (!ts.isArrayLiteralExpression(pair) || pair.elements.length !== 2) fail(mod, pair);
        const key = evaluate(mod, pair.elements[0]);
        if (typeof key?.text !== 'string') fail(mod, pair);
        entries.set(key.text, evaluate(mod, pair.elements[1]));
      }
      return { entries };
    }
    const identity = derivedCatalog.exec(node.getText(mod.sf).replace(/\s+/gu, ' '));
    if (identity) {
      const source = reference(mod, identity[1]);
      if (!source?.entries) fail(mod, node);
      const overrides = identity[3] ? reference(mod, identity[3])?.entries : undefined;
      if (identity[3] && !overrides) fail(mod, node);
      return { entries: new Map([...source.entries].map(([key, value]) => [key, overrides?.get(key) ?? { ...value, text: key }])) };
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const left = evaluate(mod, node.left);
      const right = evaluate(mod, node.right);
      if (left?.text !== undefined && right?.text !== undefined) return { ...left, text: left.text + right.text };
    }
    fail(mod, node);
  }
  return (file, name) => exported(load(path.join(root, file)), name)?.entries;
}

function fail(mod, node) {
  const { line } = locate(mod.sf, node.getStart(mod.sf));
  throw new Error(`Unsupported catalog expression in ${mod.file}:${line}: ${node.getText(mod.sf).slice(0, 100)}`);
}

export function assembledCatalogs(root) {
  const merged = catalogReader(root)(dictionaries, 'dictionaries');
  if (!merged?.has('en') || !merged?.has('es')) throw new Error('The renderer dictionary assembly must expose en and es.');
  return merged;
}
