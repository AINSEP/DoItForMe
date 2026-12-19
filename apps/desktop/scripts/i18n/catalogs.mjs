import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { pluginSources } from './plugins.mjs';

export { filesIn, root, translationsRoot, localeCodes } from './paths.mjs';
import { filesIn, root } from './paths.mjs';

function literalValue(node, bindings) {
  if (!node) return undefined;
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isIdentifier(node)) return bindings[node.text];
  if (ts.isPropertyAccessExpression(node)) return literalValue(node.expression, bindings)?.[node.name.text];
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return literalValue(node.expression, bindings);
  if (ts.isObjectLiteralExpression(node)) return objectValue(node, bindings);
  return undefined;
}

function objectValue(node, bindings) {
  const result = {};
  for (const property of node.properties) {
    if (ts.isSpreadAssignment(property)) {
      Object.assign(result, literalValue(property.expression, bindings));
    } else if (ts.isPropertyAssignment(property)) {
      const key = ts.isComputedPropertyName(property.name) ? literalValue(property.name.expression, bindings) : property.name.text;
      const value = literalValue(property.initializer, bindings);
      if (key !== undefined && value !== undefined) result[key] = value;
    }
  }
  return result;
}

export function readCatalog(file, namePattern = /Es$/u) {
  const ast = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const bindings = {};
  const messages = {};
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      bindings[node.name.text] = literalValue(node.initializer, bindings);
      if (namePattern.test(node.name.text)) Object.assign(messages, bindings[node.name.text]);
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return messages;
}

export function sourceCatalogs() {
  const directories = ['apps/desktop/src/renderer', 'features', 'packages/contracts/src/i18n', 'plugins/agent'];
  const shared = path.join(root, 'apps/desktop/node_modules/@jini-ai/ui/dist/features/i18n/dictionaries/settings-dialog.en.js');
  const library = path.join(root, 'features/library-media/src/core/catalog.ts');
  const sources = directories.flatMap((directory) => filesIn(path.join(root, directory)))
    .filter((file) => /-i18n\.ts$/u.test(file))
    .map((file) => ({
      file: path.relative(root, file),
      messages: { ...readCatalog(file, /Es$/u), ...readCatalog(file, /En$/u) },
    }))
    .filter(({ messages }) => Object.keys(messages).length);
  return [
    ...pluginSources(),
    { file: 'shared-settings-i18n.ts', messages: readCatalog(shared, /SETTINGS_DIALOG_EN$/u) },
    { file: 'library-i18n.ts', messages: readCatalog(library) },
    ...sources,
  ];
}
