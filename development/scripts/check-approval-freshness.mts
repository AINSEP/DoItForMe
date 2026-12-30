import { globSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { checkApprovalCoverage, type ApprovalBinding } from '../../packages/commands/src/freshness.ts';
import { walk } from './parity-inventory.ts';

const sources = globSync([
  'apps/desktop/src/main/**/*.ts', 'apps/desktop/src/features/*/main/**/*.ts', 'features/*/src/**/*.ts', 'plugins/agent/*/src/tools/**/*.ts',
]).filter((file) => !/\.(?:test|spec)\.ts$|\/testing\//u.test(file));

function properties(node: ts.ObjectLiteralExpression) {
  return new Map(node.properties.filter((property) => property.name).map((property) => [
    property.name!.getText().replace(/^['"]|['"]$/gu, ''),
    ts.isPropertyAssignment(property) ? property.initializer : property,
  ]));
}

function isApprovalSpec(fields: ReturnType<typeof properties>) {
  const risk = fields.get('risk');
  if (!fields.has('id') || !risk || fields.get('handlesApproval')?.getText() === 'true') return false;
  if (fields.get('uiOnly')?.getText() === 'true' && !fields.has('requiresRendererApproval')) return false;
  const declared = ts.isAsExpression(risk) ? risk.expression : risk;
  const approvalRisk = ts.isStringLiteralLike(declared) && ['external', 'destructive'].includes(declared.text);
  return approvalRisk || ['agentNeedsPerson', 'riskFor', 'plan'].some((field) => fields.has(field));
}

function commandId(id: ts.Node, source: ts.SourceFile) {
  if (ts.isStringLiteralLike(id)) return id.text;
  if (ts.isIdentifier(id)) {
    let resolved: string | undefined;
    walk(source, (node) => {
      if (ts.isVariableDeclaration(node) && node.name.getText() === id.text && node.initializer && ts.isStringLiteralLike(node.initializer)) {
        resolved = node.initializer.text;
      }
    });
    return resolved ?? id.getText();
  }
  if (!ts.isPropertyAccessExpression(id)) return id.getText();
  let resolved: string | undefined;
  walk(source, (node) => {
    if (!ts.isVariableDeclaration(node) || node.name.getText() !== id.expression.getText() || !node.initializer) return;
    const value = ts.isAsExpression(node.initializer) ? node.initializer.expression : node.initializer;
    const property = ts.isObjectLiteralExpression(value) && properties(value).get(id.name.text);
    if (property && ts.isStringLiteralLike(property)) resolved = property.text;
  });
  return resolved ?? id.getText();
}

function textValue(node: ts.Node | undefined) {
  return node && ts.isStringLiteralLike(node) ? node.text : '';
}

const astReader = async () => [];

function isRevisionBinding(node: ts.Node | undefined): node is ts.CallExpression {
  if (!node || !ts.isCallExpression(node) || node.expression.getText() !== 'revisionBinding') return false;
  return node.arguments.length === 4 || (node.arguments.length === 5 && textValue(node.arguments[4]) === 'input');
}

function authoredBinding(node: ts.Node | undefined): ApprovalBinding<unknown> | undefined {
  if (isRevisionBinding(node)) {
    return { definitionVersion: textValue(node.arguments[0]), freshness: { kind: 'revision', readRevision: astReader } };
  }
  if (!node || !ts.isObjectLiteralExpression(node)) return;
  const fields = properties(node);
  const definitionVersion = textValue(fields.get('definitionVersion'));
  const freshness = fields.get('freshness');
  if (!freshness || !ts.isObjectLiteralExpression(freshness)) return;
  const members = properties(freshness);
  const kind = textValue(members.get('kind'));
  if (kind === 'stateless') return { definitionVersion, freshness: { kind, reason: textValue(members.get('reason')) } };
  if (kind === 'revision' && members.has('readRevision')) return { definitionVersion, freshness: { kind, readRevision: astReader } };
}

function bundledActionIds() {
  return globSync('plugins/agent/*/plugin.json').flatMap((file) => {
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    return Object.keys(manifest.extensions?.difm?.actions ?? {});
  });
}

const found = new Map<string, ApprovalBinding<unknown> | undefined>();

// The quote-backed bundled actions build their prepared command directly.
function checkPreparedCommand(fields: ReturnType<typeof properties>, info: ReturnType<typeof properties>, source: ts.SourceFile) {
  if (!isApprovalSpec(info)) return;
  const binding = authoredBinding(fields.get('approvalBinding'));
  const id = info.get('id');
  if (id && ts.isStringLiteralLike(id)) found.set(id.text, binding);
  else for (const name of bundledActionIds()) found.set(name, binding);
  if (!binding) found.set(`prepared command (${source.fileName})`, undefined);
}

for (const file of sources) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  walk(source, (node) => {
    if (!ts.isObjectLiteralExpression(node)) return;
    const fields = properties(node);
    const info = fields.get('info');
    if (info && ts.isObjectLiteralExpression(info)) checkPreparedCommand(fields, properties(info), source);
    if (!isApprovalSpec(fields)) return;
    if (node.parent && ts.isPropertyAssignment(node.parent) && node.parent.name.getText() === 'info') return;
    const id = commandId(fields.get('id')!, source);
    found.set(`${id} (${file})`, authoredBinding(fields.get('approvalBinding')));
  });
}

console.log('Desktop registry approval freshness:');
const specs = [...found].map(([id, approvalBinding]) => ({ id, gated: true, approvalBinding }));
const issues = checkApprovalCoverage(specs);
const missing = new Set(issues.map(({ id }) => id));
for (const id of [...found.keys()].sort()) console.log(`  ${missing.has(id) ? 'MISSING' : 'covered'} ${id}`);
if (issues.length) process.exitCode = 1;
