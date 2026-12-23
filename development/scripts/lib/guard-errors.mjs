import path from 'node:path';
import ts from 'typescript';
import { code, finding, fingerprint, locate, nonproduction, parseSource, readSource, symbolAt } from './guard-source.mjs';

const vague = /^(?:something went wrong|unknown error|(?:an? )?(?:unexpected|unknown) error (?:has )?occurred|(?:the )?(?:request|operation|action) failed|(?:the )?local difm request failed)[.!…]?$/iu;
const copyKeys = new Set(['error', 'message', 'detail', 'reason']);
const copySinks = /^(?:set(?:Error|Failure|Status)\w*|fail|error|warn)$/u;
// These catalogs and reporters already supply reviewed copy. Resolve their bindings just as
// for the shared contract, so a new or shadowing function with a familiar name gains no trust.
const catalogs = new Map([
  ['apps/desktop/src/main/composition/diagnostics/catalog.ts', ['catalogStartupCopy', 'catalogStallWriteFailure']],
  ['apps/desktop/src/renderer/diagnostics/boundaries.tsx', ['catalogClipboardRecovery']],
  ['evals/lib/failure.mjs', ['catalogCleanupFailure', 'catalogFixtureCheckpointFailure']],
  ['features/admin/src/adapters/trash/service.ts', ['catalogTrashFailure']],
  ['features/admin/src/react/SetupWizard.tsx', ['catalogSetupFailure']],
  ['features/admin/src/react/WorkspaceSettings.tsx', ['catalogBackupFailure']],
  ['features/chat/src/react/failures.ts', ['describeFailure', 'recordFailureCopy']],
  ['features/documents/src/react/pdfs/PdfsPage.tsx', ['catalogLibraryFailure']],
  ['features/documents/src/react/slides/export.ts', ['catalogSlideAssetFailure']],
  ['features/extensions/src/tools/plugins/invoke.ts', ['catalogPluginReadFailure']],
  ['features/library-media/src/core/catalog.ts', ['catalogFileActionFailure', 'catalogScanFormFailure']],
  ['features/secrets-vault/src/adapters/secret-card-late.ts', ['catalogLateSaveFailure']],
  ['features/secrets-vault/src/adapters/secret-card-outcomes.ts', ['catalogOutcomeFailure']],
  ['features/secrets-vault/src/react/failure.ts', ['describeFailure']],
  ['features/tasks/src/core/failure-copy.ts', ['catalogTaskCopy']],
]);
const sharedFormatters = ['operationError', 'redactError', 'redactSecrets'];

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

function approvedImport(ast, node) {
  const specifier = node.moduleSpecifier.text;
  if (specifier === '@difm/contracts') return { exports: sharedFormatters, shared: true };
  const relative = specifier.startsWith('.') && path.posix.join(path.posix.dirname(ast.fileName), specifier);
  if (!relative) return { exports: [] };
  return { exports: catalogs.get(relative) ?? catalogs.get(relative.replace(/\.js$/u, '.ts')) ?? [] };
}

function trustedBindings(ast) {
  const names = ast.statements.flatMap((node) => {
    if (ts.isFunctionDeclaration(node) && node.name && catalogs.get(ast.fileName)?.includes(node.name.text)) {
      return [{ name: node.name, shared: false }];
    }
    if (!ts.isImportDeclaration(node) || node.importClause?.isTypeOnly) return [];
    const bindings = node.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) return [];
    const { exports, shared = false } = approvedImport(ast, node);
    return bindings.elements.filter((item) => !item.isTypeOnly && exports.includes((item.propertyName ?? item.name).text))
      .map(({ name }) => ({ name, shared }));
  });
  if (!names.length) return () => false;
  const options = { noLib: true, noResolve: true };
  const host = { ...ts.createCompilerHost(options), getSourceFile: () => ast };
  const checker = ts.createProgram([ast.fileName], options, host).getTypeChecker();
  const bindings = new Map(names.map(({ name, shared }) => [checker.getSymbolAtLocation(name), shared]));
  return (node, sharedOnly = false) => {
    if (!ts.isIdentifier(node)) return false;
    const symbol = checker.getSymbolAtLocation(node);
    return sharedOnly ? bindings.get(symbol) === true : bindings.has(symbol);
  };
}

function sourcedCopy(node, caught, trustedCopy) {
  if (ts.isCallExpression(node) && trustedCopy(node.expression)) return true;
  if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) return false;
  if (ts.isIdentifier(node) && caught.includes(node.text)) return false;
  if (ts.isPropertyAccessExpression(node)) return sourcedCopy(node.expression, caught, trustedCopy);
  if (ts.isConditionalExpression(node)) return sourcedCopy(node.whenTrue, caught, trustedCopy) && sourcedCopy(node.whenFalse, caught, trustedCopy);
  const children = [];
  ts.forEachChild(node, (child) => { children.push(child); });
  return children.every((child) => sourcedCopy(child, caught, trustedCopy));
}

function printedCopy(node, caught, trustedCopy) {
  if (ts.isThrowStatement(node) && node.expression && ts.isNewExpression(node.expression)) {
    const source = calleeLabel(node.expression.expression);
    if (source === 'Error' || source === 'TypeError' || source === 'RangeError') return node.expression.arguments?.[0];
  }
  if (ts.isPropertyAssignment(node) && copyKeys.has(node.name.getText().replace(/^['"]|['"]$/gu, ''))) return node.initializer;
  if (ts.isCallExpression(node) && copySinks.test(calleeLabel(node.expression))) {
    return node.arguments.find((value) => !sourcedCopy(value, caught, trustedCopy));
  }
}

function inspectCatch({ node, body, names, emit, trustedCopy }) {
  if (!names.length || !usedIn(body, names)) emit('catch-uses-error', node, 'Use the caught error to handle, classify or report the failure.');
  walk(body, (candidate) => {
    if (ts.isCallExpression(candidate) && trustedCopy(candidate.expression, true)) return false;
    const copy = printedCopy(candidate, names, trustedCopy);
    if (copy && !sourcedCopy(copy, names, trustedCopy)) emit('catch-reporter-copy', copy, 'Use catalog or reporter words for a failure in a catch.');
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
  const trustedCopy = trustedBindings(ast);
  const emit = (rule, node, message) => {
    const symbol = symbolAt(node);
    const key = `${symbol.length <= 120 ? symbol : fingerprint(symbol)}:${fingerprint(node.getText(ast))}`;
    rows.push(finding(`errors/${rule}`, file, key, { ...locate(ast, node.getStart(ast)), message }));
  };
  walk(ast, (node) => {
    if ((ts.isStringLiteralLike(node) || ts.isJsxText(node)) && vague.test(node.text.trim())) {
      emit('specific-copy', node, 'Name what failed and give the caller a next step.');
    }
    if (ts.isCatchClause(node)) inspectCatch({ node, body: node.block, names: identifierNames(node.variableDeclaration?.name), emit, trustedCopy });
    const handler = promiseCatch(node);
    if (handler) inspectCatch({ node: handler, body: handler.body, names: identifierNames(handler.parameters[0]?.name), emit, trustedCopy });
  });
  return rows;
}

export function scanErrors(root, files) {
  return files.filter(errorSource).flatMap((file) => scanErrorSource(file, readSource(root, file)));
}
