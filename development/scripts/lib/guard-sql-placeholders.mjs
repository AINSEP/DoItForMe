import ts from 'typescript';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { code, finding, git, locate, parseSource, readSource } from './guard-source.mjs';

// Match numbered parameters as SQLite tokens, skipping comments, quoted identifiers and strings.
const tokens = /--[^\r\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\[[^\]]*\]|\?[0-9]+/gu;
const isNumbered = (sql) => [...sql.matchAll(tokens)].some(([token]) => token.startsWith('?'));

function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

function sqlEntry(node) {
  const fn = node.expression;
  if (ts.isPropertyAccessExpression(fn)) return fn.name.text;
  if (ts.isElementAccessExpression(fn) && ts.isStringLiteral(fn.argumentExpression)) return fn.argumentExpression.text;
  if (ts.isIdentifier(fn)) return fn.text;
}

function alternatives(node, variables, seen = new Set()) {
  if (!node || seen.has(node)) return [];
  const next = (value) => alternatives(value, variables, new Set([...seen, node]));
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node)) return next(node.expression);
  if (ts.isTemplateExpression(node)) {
    return [node.head.text + node.templateSpans.map(({ expression, literal }) => (next(expression).join(' ') || ' ') + literal.text).join('')];
  }
  if (ts.isConditionalExpression(node)) return [...next(node.whenTrue), ...next(node.whenFalse)];
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = next(node.left), right = next(node.right);
    return (left.length ? left : [' ']).flatMap((a) => (right.length ? right : [' ']).map((b) => a + b));
  }
  if (ts.isIdentifier(node)) return (variables.get(node.text) ?? []).flatMap(next);
  return [];
}

export function numberedSqlPlaceholders(file, source) {
  if (!/\?[0-9]/u.test(source)) return [];
  const sf = parseSource(file, source);
  const variables = new Map();
  walk(sf, (node) => {
    if (!ts.isVariableDeclaration(node) || !ts.isIdentifier(node.name) || !node.initializer) return;
    const name = node.name.text;
    variables.set(name, [...(variables.get(name) ?? []), node.initializer]);
  });
  const rows = [];
  walk(sf, (node) => {
    if (!ts.isCallExpression(node) || !['prepare', 'exec'].includes(sqlEntry(node))) return;
    if (alternatives(node.arguments[0], variables).some(isNumbered)) {
      rows.push(finding('sqlite/numbered-placeholder', file, 'Use anonymous ? bindings',
        { ...locate(sf, node.getStart()), message: 'Use one anonymous SQLite placeholder and one positional argument per binding.' }));
    }
  });
  return rows;
}

export function scanSqlPlaceholders(root) {
  const files = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0');
  return [...new Set(files)].filter((file) => /^(apps|features|packages|plugins)\//u.test(file) && code.test(file) &&
    !/(?:^|\/)(?:dist|node_modules|coverage|generated|vendor)(?:\/|$)|\.d\.[cm]?ts$/u.test(file) &&
    existsSync(path.join(root, file)))
    .flatMap((file) => numberedSqlPlaceholders(file, readSource(root, file)));
}
