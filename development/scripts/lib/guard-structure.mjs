import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { compareDebt, exactRenames, snapshot } from './guard-ratchet.mjs';
import { code, finding, git, nonproduction, parseSource, readSource, sourceFiles } from './guard-source.mjs';

const baseline = 'development/quality/structure-baseline.json';

function appMain(file) {
  return file.startsWith('apps/desktop/src/main/') && code.test(file) && !nonproduction.test(file) &&
    !/(?:^|\/)migrations?(?:\/|[.-])/u.test(file) && !/[.-]migrations?\.[cm]?[jt]s$/u.test(file);
}

function calledName(expression) {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text;
  if (ts.isElementAccessExpression(expression) && ts.isStringLiteralLike(expression.argumentExpression)) return expression.argumentExpression.text;
}

export function appPrepareCalls(file, source) {
  if (!appMain(file)) return [];
  let value = 0;
  const visit = (node) => {
    if (ts.isCallExpression(node) && calledName(node.expression) === 'prepare') value += 1;
    ts.forEachChild(node, visit);
  };
  visit(parseSource(file, source));
  return value ? [finding('structure/app-main-prepare', file, 'prepare', {
    value, message: 'Move SQLite prepare calls into the adapter that owns the table.',
  })] : [];
}

const rules = [
  { rule: 'structure/app-main-prepare', startedAt: '0635e010867e0de5ab1e4fcd1c860aee79ab5a0f', includes: appMain, scan: appPrepareCalls },
];

function fromRef(root, ref) {
  if (!git(root, ['ls-tree', '--name-only', ref, '--', baseline]).trim()) return { rules: [], findings: [] };
  return JSON.parse(git(root, ['show', ref + ':' + baseline]));
}

function rowsFor(root, includes, scan, ref) {
  return sourceFiles(root, ref).filter(includes).flatMap((file) =>
    scan(file, ref ? git(root, ['show', ref + ':' + file]) : readSource(root, file)));
}

export function checkStructure({ root, base, prepare = false }) {
  const committed = fromRef(root, base);
  const head = fromRef(root, 'HEAD');
  const file = path.join(root, baseline);
  const actual = rules.flatMap(({ includes, scan }) => rowsFor(root, includes, scan));
  const proposed = prepare ? snapshot(actual, {}).findings : JSON.parse(readFileSync(file, 'utf8')).findings;
  const trusted = rules.flatMap(({ rule, startedAt, includes, scan }) => committed.rules.includes(rule)
    ? committed.findings.filter((row) => row.rule === rule)
    : rowsFor(root, includes, scan, startedAt));
  const compared = compareDebt({ actual, proposed, trusted, renames: exactRenames(root, base) });
  compared.raised.push(...compareDebt({ actual: [], proposed: proposed.filter((row) => head.rules.includes(row.rule)),
    trusted: head.findings, renames: exactRenames(root, 'HEAD') }).raised);
  const issues = Object.entries(compared).flatMap(([kind, rows]) => rows.map((row) =>
    finding(row.rule, row.file, row.key, { ...row, message: kind + ': ' + (row.message ?? row.key) })));
  if (prepare && !issues.length) {
    writeFileSync(file, JSON.stringify({ rules: rules.map(({ rule }) => rule), findings: proposed }, null, 2) + '\n');
  }
  return issues;
}
