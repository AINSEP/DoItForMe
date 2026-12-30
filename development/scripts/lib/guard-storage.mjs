import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { debtAtBase } from '@jini-ai/devops/host-checks';
import { compareDebt, exactRenames } from './guard-ratchet.mjs';
import { code, finding, git, locate, nonproduction, parseSource, readSource, sourceFiles } from './guard-source.mjs';

const adoption = 'd5c0ea32';
const baseline = 'development/quality/storage-baseline.json';
const transactionHelper = 'packages/storage/transaction.mjs';
const candidate = /\b(?:CREATE|ALTER|DROP|BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|END)\b/iu;
const ddl = /(?:^|;)\s*(?:CREATE\s+(?:(?:VIRTUAL|TEMP(?:ORARY)?)\s+)?TABLE|ALTER\s+TABLE|DROP\s+TABLE)\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?["\x60[]?([\w.]+)?/giu;
const control = /(?:^|;)\s*(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|END\s+TRANSACTION)(?=\s|;|$)[^;]*/giu;

function jiniSteps(ast) {
  const names = new Set();
  for (const node of ast.statements) {
    if (!ts.isImportDeclaration(node) || node.moduleSpecifier.text !== '@jini-ai/db/migrate') continue;
    const bindings = node.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const { name, propertyName, isTypeOnly } of bindings.elements) {
      if (!isTypeOnly && !node.importClause.isTypeOnly && (propertyName ?? name).text === 'migrate') names.add(name.text);
    }
  }
  return (node) => {
    if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || !names.has(node.expression.text)) return;
    const options = node.arguments[0];
    if (!options || !ts.isObjectLiteralExpression(options)) return;
    return options.properties.find((prop) => ts.isPropertyAssignment(prop) && prop.name.getText(ast) === 'steps')?.initializer;
  };
}

/**
 * Step lists passed to Jini migrate, plus the bodies of same-file functions spread into them
 * (`steps: [...earlySteps(client), ...laterSteps(client)]`), so a long step list can be split
 * without its DDL reading as unledgered. Only direct spreads are followed, one level deep.
 */
function ledgeredRoots(ast, steps) {
  const functions = new Map(ast.statements.filter((node) => ts.isFunctionDeclaration(node) && node.name && node.body)
    .map((node) => [node.name.text, node.body]));
  const roots = new Set();
  const walk = (node) => {
    const managed = ts.isCallExpression(node) ? steps(node) : undefined;
    if (managed) {
      roots.add(managed);
      for (const element of ts.isArrayLiteralExpression(managed) ? managed.elements : []) {
        const call = ts.isSpreadElement(element) ? element.expression : undefined;
        if (call && ts.isCallExpression(call) && ts.isIdentifier(call.expression) && functions.has(call.expression.text)) {
          roots.add(functions.get(call.expression.text));
        }
      }
    }
    ts.forEachChild(node, walk);
  };
  walk(ast);
  return roots;
}

function sqlCall(node) {
  const parent = node.parent;
  return ts.isCallExpression(parent) && ts.isPropertyAccessExpression(parent.expression) &&
    ['exec', 'prepare', 'execute', 'query', 'run'].includes(parent.expression.name.text);
}

export function scanStorageSource(file, source) {
  if (!candidate.test(source)) return [];
  const tables = new Set();
  const statements = [];
  function inspect(text, { ledgered = false, sql = false, location = {} } = {}) {
    if (!ledgered && !nonproduction.test(file)) {
      for (const [, table] of text.matchAll(ddl)) tables.add(table?.toLowerCase() ?? '<dynamic>');
    }
    if (file === transactionHelper) return;
    for (const [statement, start] of text.matchAll(control)) {
      const key = start.toUpperCase();
      const body = statement.replace(/^;?\s*/u, '').trim();
      if (sql || body === body.toUpperCase()) statements.push(finding('storage/raw-transaction', file, key, location));
    }
    if (sql && /^\s*END\s*;?\s*$/iu.test(text)) statements.push(finding('storage/raw-transaction', file, 'END', location));
  }
  if (file.endsWith('.sql')) inspect(source, { sql: true });
  else {
    const ast = parseSource(file, source);
    const steps = jiniSteps(ast);
    const ledgeredSteps = ledgeredRoots(ast, steps);
    function visit(node, ledgered = ledgeredSteps.has(node)) {
      if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
        const expression = ts.isTemplateHead(node) ? node.parent
          : ts.isTemplateMiddle(node) || ts.isTemplateTail(node) ? node.parent.parent : node;
        inspect(node.text, { ledgered, sql: sqlCall(expression), location: locate(ast, node.getStart(ast)) });
      }
      ts.forEachChild(node, (child) => { visit(child, ledgered || ledgeredSteps.has(child)); });
    }
    visit(ast);
  }
  return [...[...tables].sort().map((table) => finding('storage/unledgered-schema', file, table)), ...statements];
}

function scan(root, files, ref) {
  const candidates = ref ? new Set(git(root, ['grep', '-ilzE', '(create|alter|drop)[[:space:]]+(virtual[[:space:]]+|temp[[:space:]]+|temporary[[:space:]]+)?table|begin|savepoint|rollback|commit|release|end[[:space:]]+transaction', ref, '--', 'apps', 'packages', 'features', 'plugins', 'scripts', 'evals', 'journeys'])
    .split('\0').map((entry) => entry.slice(ref.length + 1))) : undefined;
  return files.filter((file) => (code.test(file) || file.endsWith('.sql')) && (!candidates || candidates.has(file)))
    .flatMap((file) => scanStorageSource(file, ref ? git(root, ['show', `${ref}:${file}`]) : readSource(root, file)));
}

const row = ({ rule, file, key, related, value }) => ({ rule, file, key, related, value });
function baselineRows(data) {
  const { source, findings } = data ?? {};
  if (source !== adoption || !Array.isArray(findings)) throw new Error('Missing or invalid storage guard baseline.');
  return findings;
}

function counts(rows) {
  const schemas = rows.filter(({ rule }) => rule === 'storage/unledgered-schema');
  const raw = rows.filter(({ rule }) => rule === 'storage/raw-transaction');
  return { storeSites: new Set(schemas.map(({ file }) => file)).size, schemaEntries: schemas.length,
    rawTransactions: raw.filter(({ key }) => key === 'BEGIN' || key === 'SAVEPOINT').length, rawStatements: raw.length };
}

export function checkStorageRatchet({ root, files, base, prepare, save = (write) => write() }) {
  const show = (ref) => debtAtBase({ root, file: baseline }, { baseRef: ref }) ?? null;
  const trustedBase = show(base);
  const trusted = trustedBase ? baselineRows(trustedBase) : scan(root, sourceFiles(root, adoption), adoption);
  const head = show('HEAD');
  const actual = scan(root, files);
  const file = path.join(root, baseline);
  const proposed = prepare ? actual.map(row) : baselineRows(JSON.parse(readFileSync(file, 'utf8')));
  const comparison = compareDebt({ actual, proposed, trusted, renames: exactRenames(root, trustedBase ? base : adoption) });
  if (head) comparison.raised.push(...compareDebt({
    actual: [], proposed, trusted: baselineRows(head), renames: exactRenames(root, 'HEAD'),
  }).raised);
  console.log('Storage guard', JSON.stringify({ before: counts(trusted), current: counts(actual) }));
  const issues = Object.entries(comparison).flatMap(([kind, rows]) =>
    rows.map(({ file, line, rule, key }) => `${file}${line ? ':' + line : ''} ${rule} ${kind} (${key})`));
  if (prepare && !issues.length) {
    save(() => writeFileSync(file, `{\n  "source": "${adoption}",\n  "findings": [\n${proposed.map((finding) => '    ' + JSON.stringify(finding)).join(',\n')}\n  ]\n}\n`));
  }
  return issues;
}
