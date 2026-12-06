import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export const code = /\.(?:[cm]?[jt]s|[jt]sx)$/u;
export const rendererSource = /^(?:apps\/desktop\/src\/(?:renderer|features\/[^/]+\/renderer)\/|features\/[^/]+\/src\/react\/|packages\/[^/]+\/src\/)/u;
export const desktopRenderer = /^apps\/desktop\/src\/(?:renderer|features\/[^/]+\/renderer)\//u;
export const nonproduction = /(?:^|\/)(?:testing|tests?|__tests__|__mocks__|fixtures)(?:\/|\.[cm]?[jt]sx?$)|\.(?:test|spec|stories)\.[cm]?[jt]sx?$/u;
const generated = /(?:^|\/)(?:dist|node_modules|coverage|generated|vendor)(?:\/|$)|\.d\.[cm]?ts$/u;
const maintained = /^(?:apps\/desktop\/(?:src\/|scripts\/|vite\.config\.mts$)|(?:packages|features|plugins\/agent)\/[^/]+\/|(?:scripts|evals|journeys)\/)/u;

export function git(root, args, options = {}) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options });
}

export function sourceFiles(root, ref) {
  const args = ref ? ['ls-tree', '-r', '--name-only', '-z', ref] : ['ls-files', '-z', '--cached', '--others', '--exclude-standard'];
  return [...new Set(git(root, args).split('\0'))].filter((file) => maintained.test(file) && !generated.test(file) && (ref || existsSync(path.join(root, file)))).sort();
}

export function parseSource(file, source) {
  return ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
}

export function readSource(root, file) {
  return readFileSync(path.join(root, file), 'utf8');
}

export function locate(sf, pos) {
  const { line, character } = sf.getLineAndCharacterOfPosition(pos);
  return { line: line + 1, column: character + 1 };
}

export function nodeAt(node, pos) {
  return nodeAtChild(node, pos) ?? node;
}

function nodeAtChild(node, pos) {
  return ts.forEachChild(node, (child) => child.getStart() <= pos && pos < child.end ? nodeAt(child, pos) : undefined);
}

const digest = (text) => createHash('sha256').update(text).digest('hex').slice(0, 20);
export const fingerprint = (text) => digest(text.trim().replace(/\s+/gu, ' '));

function functionLabel(node) {
  const owner = node.parent;
  const name = node.name ?? owner.name ?? (ts.isBinaryExpression(owner) && owner.right === node ? owner.left : undefined);
  if (name) return name.getText();
  if (owner.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword)) return 'default';
  const call = ts.isCallExpression(owner) ? owner.expression.getText() : ts.SyntaxKind[owner.kind];
  return `${call}:${fingerprint(node.getText().slice(0, node.body ? node.body.getStart() - node.getStart() : 0))}`;
}

export function symbolAt(node) {
  const names = [];
  for (let at = node; at?.parent; at = at.parent) {
    if (ts.isFunctionLike(at)) names.unshift(functionLabel(at));
    else if ((ts.isClassLike(at) || ts.isModuleDeclaration(at)) && at.name) names.unshift(at.name.getText());
  }
  return names.join('/') || '<module>';
}

export function finding(rule, file, key, { value = 1, related = [], line, column, message } = {}) {
  return { rule, file, key, related, value, line, column, message };
}
