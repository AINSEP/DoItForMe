/**
 * Dates and numbers on screen follow the language chosen in the app. Called without a locale,
 * toLocaleString and its siblings follow the computer's language instead.
 */
import ts from 'typescript';
import { code, nonproduction, readSource } from './guard-source.mjs';

const screens = /^(?:features\/[^/]+\/src\/react|apps\/desktop\/src\/renderer)\//u;
const methods = new Set(['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString']);

const missing = (locale) => !locale || (ts.isIdentifier(locale) && locale.text === 'undefined') ||
  (ts.isArrayLiteralExpression(locale) && !locale.elements.length);

function methodName({ expression }) {
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text;
  if (ts.isElementAccessExpression(expression) && ts.isStringLiteralLike(expression.argumentExpression)) return expression.argumentExpression.text;
  return undefined;
}

function scanSource(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found = [];
  const visit = (node) => {
    if (ts.isCallExpression(node) && methods.has(methodName(node)) && missing(node.arguments[0])) {
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      found.push(`  ${file}:${line} ${methodName(node)} needs the app's locale, e.g. ${methodName(node)}(locale).`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** Strict: there is no allowance for this one. */
export function scanLocale(root, files) {
  return files.filter((file) => screens.test(file) && code.test(file) && !nonproduction.test(file))
    .flatMap((file) => scanSource(file, readSource(root, file)));
}
