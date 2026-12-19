import { globSync, readFileSync } from 'node:fs';
import ts from 'typescript';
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

function canPrompt(risk: ts.Node): boolean {
  if (ts.isAsExpression(risk) || ts.isParenthesizedExpression(risk)) return canPrompt(risk.expression);
  if (ts.isStringLiteralLike(risk)) return ['external', 'destructive'].includes(risk.text);
  if (ts.isConditionalExpression(risk)) return canPrompt(risk.whenTrue) || canPrompt(risk.whenFalse);
  // A value supplied by another function can include an approval-gated risk.
  return true;
}

function dynamicApproval(riskFor: ts.Node) {
  if (!ts.isArrowFunction(riskFor) && !ts.isFunctionExpression(riskFor)) return true;
  if (!ts.isBlock(riskFor.body)) return canPrompt(riskFor.body);
  let canReview = false;
  walk(riskFor.body, (node) => {
    if (ts.isReturnStatement(node) && node.expression && canPrompt(node.expression)) canReview = true;
  });
  return canReview;
}

function isApprovalSpec(fields: ReturnType<typeof properties>) {
  const risk = fields.get('risk');
  if (!fields.has('id') || !risk || fields.get('handlesApproval')?.getText() === 'true') return false;
  if (fields.get('uiOnly')?.getText() === 'true' && !fields.has('requiresRendererApproval')) return false;
  const dynamic = fields.get('riskFor');
  const declared = ts.isAsExpression(risk) ? risk.expression : risk;
  const approvalRisk = ts.isStringLiteralLike(declared) && canPrompt(declared);
  return approvalRisk || fields.has('agentNeedsPerson') || Boolean(dynamic && dynamicApproval(dynamic));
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

function hasFreshness(fields: ReturnType<typeof properties>) {
  if (fields.has('revision')) return true;
  const freshness = fields.get('freshness');
  const reason = fields.get('freshnessReason');
  return Boolean(freshness && ts.isStringLiteralLike(freshness) && freshness.text === 'stateless'
    && reason && ts.isStringLiteralLike(reason) && reason.text.trim() && !/[\r\n]/u.test(reason.text));
}

function preparedFreshness(prepare: ts.Node | undefined, source: ts.SourceFile) {
  const call = prepare && ts.isArrowFunction(prepare) ? prepare.body : undefined;
  if (!call || !ts.isCallExpression(call)) return false;
  const name = call.expression.getText();
  const factory = source.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.getText() === name);
  let covered = false;
  if (factory) walk(factory, (node) => {
    if (ts.isReturnStatement(node) && node.expression && ts.isObjectLiteralExpression(node.expression)) {
      covered ||= hasFreshness(properties(node.expression));
    }
  });
  return covered;
}

function bundledActionIds() {
  return globSync('plugins/agent/*/plugin.json').flatMap((file) => {
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    return Object.keys(manifest.extensions?.difm?.actions ?? {});
  });
}

const found = new Map<string, boolean>();

// The quote-backed bundled actions build their prepared command directly.
function checkPreparedCommand(fields: ReturnType<typeof properties>, info: ReturnType<typeof properties>, source: ts.SourceFile) {
  if (!isApprovalSpec(info)) return;
  const covered = preparedFreshness(fields.get('prepare'), source);
  const id = info.get('id');
  if (id && ts.isStringLiteralLike(id)) found.set(id.text, covered);
  else for (const name of bundledActionIds()) found.set(name, covered);
  if (!covered) found.set(`prepared command (${source.fileName})`, false);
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
    found.set(`${id} (${file})`, hasFreshness(fields));
  });
}

console.log('Desktop registry approval freshness:');
for (const [id, covered] of [...found].sort()) console.log(`  ${covered ? 'covered' : 'MISSING'} ${id}`);
if ([...found.values()].includes(false)) process.exitCode = 1;
