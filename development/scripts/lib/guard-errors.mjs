import ts from 'typescript';
import { code, finding, fingerprint, locate, nonproduction, parseSource, readSource, symbolAt } from './guard-source.mjs';

const vague = /^(?:something went wrong|unknown error|(?:an? )?(?:unexpected|unknown) error (?:has )?occurred|(?:the )?(?:request|operation|action) failed|(?:the )?local difm request failed)[.!…]?$/iu;
const copyKeys = new Set(['error', 'message', 'detail', 'reason']);
const copySinks = /^(?:set(?:Error|Failure|Status)\w*|fail|error|warn)$/u;
const trustedCall = /^(?:catalog\w*|\w*Reporter|reporter|recordFailureCopy|recordFailureReference|describeActionFailureCopy|priorFailure|sendFailure|dispatch|\w*\.reporter\.(?:record|describe)|reporter\.(?:record|describe))$/u;

export function errorSource(file) {
  return code.test(file) && !nonproduction.test(file);
}

function walk(node, visit) {
  if (visit(node) === false) return;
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

function trustedImports(ast) {
  const approved = (node) => {
    if (node.moduleSpecifier.text === '@difm/contracts') return ['operationError', 'redactError', 'redactSecrets'];
    if (ast.fileName.startsWith('features/secrets-vault/src/react/') && /^(?:\.\.?\/)+failure\.ts$/u.test(node.moduleSpecifier.text)) {
      return ['describeFailure'];
    }
    if (ast.fileName.startsWith('features/chat/src/react/audio/') && node.moduleSpecifier.text === '../failures.js') {
      return ['describeFailure'];
    }
    return [];
  };
  const imports = ast.statements.filter((node) => ts.isImportDeclaration(node) &&
    !node.importClause?.isTypeOnly);
  const names = imports.flatMap((node) => {
    const bindings = node.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) return [];
    const exports = approved(node);
    return bindings.elements.filter((item) => !item.isTypeOnly && exports.includes((item.propertyName ?? item.name).text));
  });
  if (!names.length) return () => false;
  const options = { noLib: true, noResolve: true };
  const host = { ...ts.createCompilerHost(options), getSourceFile: () => ast };
  const checker = ts.createProgram([ast.fileName], options, host).getTypeChecker();
  const bindings = new Set(names.map(({ name }) => checker.getSymbolAtLocation(name)));
  return (node) => ts.isIdentifier(node) && bindings.has(checker.getSymbolAtLocation(node));
}

function sourcedCopy(node, caught, contractCall) {
  if (ts.isCallExpression(node) && (contractCall(node.expression) || trustedCall.test(node.expression.getText()))) return true;
  if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) return false;
  if (ts.isIdentifier(node) && caught.includes(node.text)) return false;
  if (ts.isPropertyAccessExpression(node)) return sourcedCopy(node.expression, caught, contractCall);
  if (ts.isConditionalExpression(node)) return sourcedCopy(node.whenTrue, caught, contractCall) && sourcedCopy(node.whenFalse, caught, contractCall);
  const children = [];
  ts.forEachChild(node, (child) => { children.push(child); });
  return children.every((child) => sourcedCopy(child, caught, contractCall));
}

function printedCopy(node, caught, contractCall) {
  if (ts.isThrowStatement(node) && node.expression && ts.isNewExpression(node.expression)) {
    const source = calleeLabel(node.expression.expression);
    if (source === 'Error' || source === 'TypeError' || source === 'RangeError') return node.expression.arguments?.[0];
  }
  if (ts.isPropertyAssignment(node) && copyKeys.has(node.name.getText().replace(/^['"]|['"]$/gu, ''))) return node.initializer;
  if (ts.isCallExpression(node) && copySinks.test(calleeLabel(node.expression))) {
    return node.arguments.find((value) => !sourcedCopy(value, caught, contractCall));
  }
}

function inspectCatch({ node, body, names, emit, contractCall }) {
  if (!names.length || !usedIn(body, names)) emit('catch-uses-error', node, 'Use the caught error to handle, classify or report the failure.');
  walk(body, (candidate) => {
    if (ts.isCallExpression(candidate) && contractCall(candidate.expression)) return false;
    const copy = printedCopy(candidate, names, contractCall);
    if (copy && !sourcedCopy(copy, names, contractCall)) emit('catch-reporter-copy', copy, 'Use catalog or reporter words for a failure in a catch.');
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
  const contractCall = trustedImports(ast);
  const emit = (rule, node, message) => {
    const symbol = symbolAt(node);
    const key = `${symbol.length <= 120 ? symbol : fingerprint(symbol)}:${fingerprint(node.getText(ast))}`;
    rows.push(finding(`errors/${rule}`, file, key, { ...locate(ast, node.getStart(ast)), message }));
  };
  walk(ast, (node) => {
    if ((ts.isStringLiteralLike(node) || ts.isJsxText(node)) && vague.test(node.text.trim())) {
      emit('specific-copy', node, 'Name what failed and give the caller a next step.');
    }
    if (ts.isCatchClause(node)) inspectCatch({ node, body: node.block, names: identifierNames(node.variableDeclaration?.name), emit, contractCall });
    const handler = promiseCatch(node);
    if (handler) inspectCatch({ node: handler, body: handler.body, names: identifierNames(handler.parameters[0]?.name), emit, contractCall });
  });
  return rows;
}

export function scanErrors(root, files) {
  return files.filter(errorSource).flatMap((file) => scanErrorSource(file, readSource(root, file)));
}
