import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { it } from 'node:test';
import ts from 'typescript';

const root = resolve(import.meta.dirname, '../../../..');
const sources = ['apps/*/src/**/*.tsx', 'features/*/src/**/*.tsx', 'plugins/*/*/src/**/*.tsx'];
/** What a workspace window may hold directly: the form layout, or an element that is the padded body or layout. */
const padded = /\bdifm-dialog-(?:body|layout)\b/u;

/** These return the form layout themselves. */
const layouts = /(?:^|\.)(?:DialogForm|RecipeForm)$/u;

function isPadded(node: ts.JsxElement | ts.JsxSelfClosingElement) {
  const opening = ts.isJsxElement(node) ? node.openingElement : node;
  if (layouts.test(opening.tagName.getText())) return true;
  return opening.attributes.properties.some((prop) => ts.isJsxAttribute(prop) && prop.name.getText() === 'className'
    && padded.test(prop.initializer?.getText() ?? ''));
}

/** The parts of a condition or fragment that can end up on screen. */
function branches(node: ts.Node): readonly ts.Node[] | undefined {
  if (ts.isJsxExpression(node)) return node.expression ? [node.expression] : [];
  if (ts.isJsxFragment(node)) return node.children;
  if (ts.isParenthesizedExpression(node)) return [node.expression];
  if (ts.isConditionalExpression(node)) return [node.whenTrue, node.whenFalse];
  return ts.isBinaryExpression(node) ? [node.right] : undefined;
}

/** Every element a window would render at its top level, looking through conditions and fragments. */
function unpadded(node: ts.Node): string[] {
  if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) return isPadded(node) ? [] : [node.getText().split('\n')[0]!];
  if (ts.isJsxText(node)) return node.text.trim() ? [node.text.trim()] : [];
  return branches(node)?.flatMap(unpadded) ?? [node.getText()];
}

function windows(file: string) {
  const ast = ts.createSourceFile(file, readFileSync(resolve(root, file), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: ts.JsxElement[] = [];
  const visit = (node: ts.Node) => {
    // `Dialog` is the local name some features give the same window. The admin pages' own window takes a `ui` prop.
    if (ts.isJsxElement(node) && /(?:^|\.)(?:WorkspaceDialog|Dialog)$/u.test(node.openingElement.tagName.getText())
      && !node.openingElement.attributes.properties.some((prop) => ts.isJsxAttribute(prop) && prop.name.getText() === 'ui')) found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return found;
}

it('gives every workspace window a padded body', () => {
  const files = globSync(sources, { cwd: root }).filter((file) => !file.includes('node_modules') && !/\.test\.tsx$/u.test(file));
  const all = files.flatMap((file) => windows(file).map((window) => ({ file, window })));
  assert.ok(all.length > 20, `Expected to find the app's windows, found ${all.length}`);
  assert.deepEqual(all.flatMap(({ file, window }) => window.children.flatMap(unpadded).map((text) => `${file}: ${text}`)), []);
});
