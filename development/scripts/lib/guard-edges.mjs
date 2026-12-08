import { parse } from 'postcss';
import ts from 'typescript';
import { locate, parseSource, readSource } from './guard-source.mjs';

function importKind(node) {
  const clause = node.importClause ?? node.exportClause;
  if (node.isTypeOnly || clause?.isTypeOnly) return 'type';
  // Under verbatimModuleSyntax an inline "import { type X }" can retain an empty
  // side-effect import. Only a declaration-level "import type" is unconditionally erased.
  return 'module';
}

export function sourceEdges(file, source) {
  const ast = parseSource(file, source);
  const edges = [];
  function add(node, kind, site = node) {
    if (!site) return;
    edges.push({ from: file, specifier: node && ts.isStringLiteralLike(node) ? node.text : null,
      expression: node?.getText(ast), kind, ...locate(ast, site.getStart(ast)) });
  }
  function visit(node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      add(node.moduleSpecifier, importKind(node));
    }
    if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      add(node.moduleReference.expression, node.isTypeOnly ? 'type' : 'require');
    }
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) add(node.argument.literal, 'type');
    if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) add(node.arguments[0], 'dynamic', node);
      const callee = node.expression.getText(ast);
      if (['require', 'module.require', 'process.getBuiltinModule'].includes(callee)) {
        add(node.arguments[0], 'require', node);
      }
      if (['require.resolve', 'import.meta.resolve'].includes(callee)) add(node.arguments[0], 'resolution', node);
      if (/^import\.meta\.glob(?:Eager)?$/u.test(callee)) {
        // A pattern is not a single static module. It needs a deliberately modeled loader edge.
        edges.push({ from: file, specifier: null, expression: node.getText(ast), kind: 'glob', ...locate(ast, node.getStart(ast)) });
      }
    }
    if (ts.isNewExpression(node) && node.expression.getText(ast) === 'URL' &&
        node.arguments?.[1]?.getText(ast) === 'import.meta.url') add(node.arguments[0], 'asset', node);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  for (const ref of ast.referencedFiles) edges.push({ from: file, specifier: ref.fileName, kind: 'type', ...locate(ast, ref.pos) });
  return edges;
}

const importPath = /^(?:url\(\s*)?(?:"([^"]+)"|'([^']+)'|([^\s)'";]+))/u;
const cssUrl = /url\(\s*(?:"([^"]+)"|'([^']+)'|([^\s)'"]+))\s*\)/gu;

export function cssEdges(file, source) {
  const result = [];
  function add(match, node, kind) {
    const specifier = match?.[1] ?? match?.[2] ?? match?.[3];
    if (!specifier || specifier.startsWith('#')) return;
    // CSS bare asset and stylesheet URLs are relative, except explicitly scoped package imports.
    const local = /^(?:\.|\/|@|[a-z]+:)/iu.test(specifier) ? specifier : `./${specifier}`;
    result.push({ from: file, specifier: local, kind, line: node.source.start.line, column: node.source.start.column });
  }
  const sheet = parse(source, { from: file });
  sheet.walkAtRules('import', (node) => { add(importPath.exec(node.params.trim()), node, 'css'); });
  sheet.walkDecls((node) => { for (const match of node.value.matchAll(cssUrl)) add(match, node, 'asset'); });
  return result;
}

export function pluginManifestEdges(root, files) {
  return files.filter((file) => /^plugins\/agent\/[^/]+\/(?:plugin|mcp)\.json$/u.test(file)).flatMap((file) => {
    const value = JSON.parse(readSource(root, file));
    const edges = [];
    function visit(node, key) {
      if (typeof node === 'string' && /^(?:adapter|server|module|entry|command|args)$/u.test(key) && /^(?:\.\/|[\w-]+\.[cm]?js$)/u.test(node)) {
        edges.push({ from: file, specifier: node.startsWith('.') ? node : `./${node}`, kind: 'plugin' });
      } else if (node && typeof node === 'object') {
        for (const [child, value] of Object.entries(node)) visit(value, Array.isArray(node) ? key : child);
      }
    }
    visit(value, '');
    return edges;
  });
}
