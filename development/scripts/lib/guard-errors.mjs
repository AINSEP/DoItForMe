import ts from 'typescript';
import { code, finding, fingerprint, locate, nonproduction, parseSource, readSource, symbolAt } from './guard-source.mjs';

const vague = /^(?:something went wrong|unknown error|(?:an? )?(?:unexpected|unknown) error (?:has )?occurred|(?:the )?(?:request|operation|action) failed|(?:the )?local difm request failed)[.!…]?$/iu;
const copyKeys = new Set(['error', 'message', 'detail', 'reason']);
const copySinks = /^(?:set(?:Error|Failure|Status)\w*|fail|error|warn)$/u;
const trustedCall = /^(?:catalog\w*|\w*Reporter|reporter|describeFailure|recordFailureCopy|recordFailureReference|describeActionFailureCopy|priorFailure|sendFailure|dispatch|\w*\.reporter\.(?:record|describe)|reporter\.(?:record|describe))$/u;

export function errorSource(file) {
  return code.test(file) && !nonproduction.test(file);
}

function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

function identifierNames(node) {
  if (!node) return [];
  if (ts.isIdentifier(node)) return [node.text];
  if (ts.isObjectBindingPattern(node) || ts.isArrayBindingPattern(node)) {
    return node.elements.flatMap((element) => ts.isBindingElement(element) ? identifierNames(element.name) : []);
  }
  return [];
}

function usedIn(node, names) {
  const parent = node.parent;
  if (ts.isFunctionLike(node) && node.parameters.some(({ name }) => identifierNames(name).some((id) => names.includes(id)))) return false;
  if (ts.isCatchClause(node) && identifierNames(node.variableDeclaration?.name).some((id) => names.includes(id))) return false;
  if (ts.isIdentifier(node) && names.includes(node.text)) {
    if (!(ts.isPropertyAccessExpression(parent) && parent.name === node) &&
        !(ts.isPropertyAssignment(parent) && parent.name === node) &&
        !(ts.isVariableDeclaration(parent) && parent.name === node)) return true;
  }
  return Boolean(ts.forEachChild(node, (child) => usedIn(child, names) || undefined));
}

function calleeLabel(node) {
  return ts.isPropertyAccessExpression(node) ? node.name.text : ts.isIdentifier(node) ? node.text : '';
}

function sourcedCopy(node, caught) {
  if (ts.isCallExpression(node) && trustedCall.test(node.expression.getText())) return true;
  if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) return false;
  if (ts.isIdentifier(node) && caught.includes(node.text)) return false;
  if (ts.isPropertyAccessExpression(node)) return sourcedCopy(node.expression, caught);
  if (ts.isConditionalExpression(node)) return sourcedCopy(node.whenTrue, caught) && sourcedCopy(node.whenFalse, caught);
  return ts.forEachChild(node, (child) => sourcedCopy(child, caught) ? undefined : false) !== false;
}

function printedCopy(node, caught) {
  if (ts.isThrowStatement(node) && node.expression && ts.isNewExpression(node.expression)) {
    const source = calleeLabel(node.expression.expression);
    if (source === 'Error' || source === 'TypeError' || source === 'RangeError') return node.expression.arguments?.[0];
  }
  if (ts.isPropertyAssignment(node) && copyKeys.has(node.name.getText().replace(/^['"]|['"]$/gu, ''))) return node.initializer;
  if (ts.isCallExpression(node) && copySinks.test(calleeLabel(node.expression))) {
    return node.arguments.find((value) => !sourcedCopy(value, caught));
  }
}

function inspectCatch({ node, body, names, emit }) {
  if (!names.length || !usedIn(body, names)) emit('catch-uses-error', node, 'Use the caught error to handle, classify or report the failure.');
  walk(body, (candidate) => {
    const copy = printedCopy(candidate, names);
    if (copy && !sourcedCopy(copy, names)) emit('catch-reporter-copy', copy, 'Use catalog or reporter words for a failure in a catch.');
  });
}

function promiseCatch(node) {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== 'catch') return;
  const handler = node.arguments[0];
  if (handler && (ts.isArrowFunction(handler) || ts.isFunctionExpression(handler))) return handler;
}

export function scanErrorSource(file, source) {
  const ast = parseSource(file, source);
  const rows = [];
  const emit = (rule, node, message) => {
    const symbol = symbolAt(node);
    const key = `${symbol.length <= 120 ? symbol : fingerprint(symbol)}:${fingerprint(node.getText(ast))}`;
    rows.push(finding(`errors/${rule}`, file, key, { ...locate(ast, node.getStart(ast)), message }));
  };
  walk(ast, (node) => {
    if ((ts.isStringLiteralLike(node) || ts.isJsxText(node)) && vague.test(node.text.trim())) {
      emit('specific-copy', node, 'Name what failed and give the caller a next step.');
    }
    if (ts.isCatchClause(node)) inspectCatch({ node, body: node.block, names: identifierNames(node.variableDeclaration?.name), emit });
    const handler = promiseCatch(node);
    if (handler) inspectCatch({ node: handler, body: handler.body, names: identifierNames(handler.parameters[0]?.name), emit });
  });
  return rows;
}

export function scanErrors(root, files) {
  return files.filter(errorSource).flatMap((file) => scanErrorSource(file, readSource(root, file)));
}
