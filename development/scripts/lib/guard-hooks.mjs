/**
 * AST scan for the hook-injection rule (owner HARD rule 2026-11-16): a React component must receive every
 * custom hook as a prop (defaulted to the real hook, or required and supplied by the host), `function X({ useFooHook = useFoo }) { useFooHook(); }`.
 * React built-ins are exempt. Uses the TypeScript compiler API, never regex, to find component bodies.
 */
import ts from 'typescript';
import { finding, fingerprint, nonproduction, readSource, rendererSource } from './guard-source.mjs';

export const BUILTIN_HOOKS = new Set([
  'useState', 'useEffect', 'useRef', 'useMemo', 'useCallback', 'useContext', 'useId', 'useReducer',
  'useLayoutEffect', 'useSyncExternalStore', 'useTransition', 'useDeferredValue', 'useImperativeHandle',
  'useInsertionEffect', 'useOptimistic', 'useActionState', 'useFormStatus', 'use', 'useDebugValue',
]);
const HOOK_NAME = /^use[A-Z]/;
const COMPONENT_NAME = /^[A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*$/;
const WRAPPERS = new Set(['memo', 'forwardRef']);

function calleeName(expr) {
  if (ts.isIdentifier(expr)) return expr.text;
  return ts.isPropertyAccessExpression(expr) ? expr.name.text : undefined;
}

function stripWrappers(node) {
  let current = node;
  while (current && (ts.isParenthesizedExpression(current) || ts.isAsExpression(current))) current = current.expression;
  return current;
}

/** The function behind `const X = memo(forwardRef(() => ...))`, or the function itself. */
function componentFunction(init) {
  let node = stripWrappers(init);
  while (node && ts.isCallExpression(node) && WRAPPERS.has(calleeName(node.expression))) node = stripWrappers(node.arguments[0]);
  return node && (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) ? node : undefined;
}

function declaredComponent(node) {
  if (ts.isFunctionDeclaration(node) && node.name && node.body) return { name: node.name.text, fn: node };
  if (!ts.isVariableDeclaration(node) || !ts.isIdentifier(node.name) || !node.initializer) return undefined;
  const fn = componentFunction(node.initializer);
  return fn ? { name: node.name.text, fn } : undefined;
}

function findComponents(sf) {
  const found = [];
  const visit = node => {
    const component = declaredComponent(node);
    if (component && COMPONENT_NAME.test(component.name)) found.push(component);
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

function bindingNames(name) {
  if (ts.isIdentifier(name)) return [name.text];
  return name.elements.flatMap(element => ts.isOmittedExpression(element) ? [] : bindingNames(element.name));
}

function isSupplied(value, supplied) {
  const source = stripWrappers(value);
  if (!source) return false;
  if (ts.isIdentifier(source)) return supplied.has(source.text);
  return ts.isPropertyAccessExpression(source) && isSupplied(source.expression, supplied);
}

function declarationsIn(statement) {
  return ts.isVariableStatement(statement) ? statement.declarationList.declarations : [];
}

function propAliasDeclarations(fn) {
  if (!fn.body || !ts.isBlock(fn.body)) return [];
  return fn.body.statements.flatMap(statement => {
    if (!ts.isVariableStatement(statement) || !(statement.declarationList.flags & ts.NodeFlags.Const)) return [];
    return declarationsIn(statement);
  });
}

/**
 * Hooks the host supplies instead of the component importing them: a hook-named destructured prop or
 * parameter (defaulted `{ useFooHook = useFoo }` or REQUIRED `{ useFoo }`), a hook-named plain parameter, or
 * `const { useFoo } = props`. `props.useFoo()` is a property access and is never flagged to begin with.
 * Follow immutable aliases rooted in props so a host can group related hooks under a single binding.
 */
/** Hook-named bindings of a destructuring pattern, nested patterns included; defaulted or required alike. */
function suppliedBindings(fn) {
  // Plain parameter identifiers, the targets of `const { useFoo } = props` inside the body.
  const supplied = new Set(fn.parameters.flatMap(param => bindingNames(param.name)));
  for (const declaration of propAliasDeclarations(fn)) {
    if (!isSupplied(declaration.initializer, supplied)) continue;
    for (const alias of bindingNames(declaration.name)) supplied.add(alias);
  }
  return supplied;
}

function blockBindsName(block, name) {
  return block.statements.some(statement => declarationsIn(statement)
    .some(decl => bindingNames(decl.name).includes(name)));
}

function shadowsInjection(node, fn, name) {
  for (let scope = node.parent; scope && scope !== fn.body; scope = scope.parent) {
    if (ts.isBlock(scope) && blockBindsName(scope, name)) return true;
    if (ts.isFunctionLike(scope) && scope.parameters.some(param => bindingNames(param.name).includes(name))) return true;
  }
  return false;
}

function flaggedHook(node, supplied, fn, reactBindings) {
  if (!ts.isCallExpression(node)) return;
  const callee = node.expression;
  const name = calleeName(callee);
  if (!name || !HOOK_NAME.test(name)) return;
  if (ts.isIdentifier(callee)) {
    if (reactBindings.has(name) || (supplied.has(name) && !shadowsInjection(node, fn, name))) return;
  } else if (ts.isPropertyAccessExpression(callee)) {
    if (isSupplied(callee.expression, supplied) ||
        (reactBindings.has(callee.expression.getText()) && BUILTIN_HOOKS.has(name))) return;
  } else return;
  return callee.getText();
}

function reactImports(sf) {
  const bindings = new Set();
  for (const node of sf.statements) {
    if (!ts.isImportDeclaration(node) || !['react', 'react-dom'].includes(node.moduleSpecifier.text)) continue;
    const clause = node.importClause;
    if (clause?.name) bindings.add(clause.name.text);
    const named = clause?.namedBindings;
    if (named && ts.isNamespaceImport(named)) bindings.add(named.name.text);
    if (named && ts.isNamedImports(named)) {
      for (const { name, propertyName } of named.elements) {
        if (BUILTIN_HOOKS.has((propertyName ?? name).text)) bindings.add(name.text);
      }
    }
  }
  return bindings;
}

function hookCallsIn({ fn, component }, sf, componentFns, reactBindings) {
  const supplied = suppliedBindings(fn);
  const calls = [];
  const visit = node => {
    if (node !== fn && componentFns.has(node)) return;
    const hook = flaggedHook(node, supplied, fn, reactBindings);
    if (hook) {
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
      calls.push({ file: sf.fileName, line, component, hook, anchor: fingerprint(node.getText(sf)) });
    }
    ts.forEachChild(node, visit);
  };
  visit(fn);
  return calls;
}

/** Every custom-hook call a React component makes without receiving that hook as a defaulted prop. */
export function scanSource(fileName, text) {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const components = findComponents(sf);
  const componentFns = new Set(components.map(c => c.fn));
  const reactBindings = reactImports(sf);
  return components.flatMap(c => hookCallsIn({ fn: c.fn, component: c.name }, sf, componentFns, reactBindings));
}


export function scanHooks(root, files) {
  const composition = /^apps\/desktop\/src\/renderer\/(?:App\.tsx$|composition\/)/u;
  return files.filter((file) => rendererSource.test(file) && /\.[jt]sx$/u.test(file) &&
    !nonproduction.test(file) && !composition.test(file)).flatMap((file) =>
    scanSource(file, readSource(root, file)).map(({ line, component, hook, anchor }) =>
      finding('hooks/not-injected', file, JSON.stringify([component, hook, anchor]), { line,
        message: `Inject ${hook} into ${component} as a prop.` })));
}
