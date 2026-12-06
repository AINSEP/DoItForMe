import ts from 'typescript';

import { assembledCatalogs, placeholders } from '../../../development/scripts/lib/guard-catalogs.mjs';
import { desktopRenderer, finding, locate, nonproduction, parseSource, readSource, rendererSource, symbolAt } from '../../../development/scripts/lib/guard-source.mjs';
const isCopy = /\p{L}/u;
const textProp = /^(?:aria-label|aria-description|aria-valuetext|alt|title|label|labels|description|subtitle|hint|placeholder|message|summary|caption|heading|kicker|lede|text|tooltip|children|emptyState|(?:.*)(?:Label|Title|Description|Message|Text|Placeholder|Hint|Tooltip))$/u;

function checkExpression(node, report) {
  if (ts.isStringLiteralLike(node)) {
    report(node, node.text);
  } else if (ts.isTemplateExpression(node)) {
    report(node, [node.head.text, ...node.templateSpans.map(({ literal }) => literal.text)].join(' '));
  } else if (ts.isConditionalExpression(node)) {
    checkExpression(node.whenTrue, report);
    checkExpression(node.whenFalse, report);
  } else if (ts.isBinaryExpression(node)) {
    const operator = node.operatorToken.kind;
    if ([ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.PlusToken].includes(operator)) {
      checkExpression(node.left, report);
    }
    if ([ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.PlusToken].includes(operator)) {
      checkExpression(node.right, report);
    }
  } else if (ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node) || ts.isAsExpression(node)) {
    checkExpression(node.expression, report);
  } else if (ts.isArrayLiteralExpression(node)) {
    for (const item of node.elements) checkExpression(item, report);
  } else if (ts.isObjectLiteralExpression(node)) {
    for (const prop of node.properties) {
      if (ts.isPropertyAssignment(prop) && textProp.test(prop.name.getText().replace(/^['"]|['"]$/gu, ''))) {
        checkExpression(prop.initializer, report);
      }
    }
  }
}

function scanCopy(file, ast) {
  const findings = [];
  const report = (node, value) => {
    const message = value.trim().replace(/\s+/gu, ' ');
    if (!isCopy.test(message)) return;
    findings.push(finding('i18n/hardcoded-copy', file, JSON.stringify([symbolAt(node), message]),
      { ...locate(ast, node.getStart(ast)), message: `Use a catalog for ${JSON.stringify(message)}.` }));
  };
  function visit(node) {
    if (ts.isJsxText(node)) report(node, node.text);
    if (ts.isJsxAttribute(node) && node.initializer && textProp.test(node.name.getText(ast))) {
      const text = ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer;
      if (text) checkExpression(text, report);
    }
    if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) checkExpression(node.expression, report);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return findings;
}

const translateCall = /^(?:t|translate|browserText)$/u;
const semanticKey = /^[a-z][\w-]*(?:\.[a-z][\w-]*)+$/u;

function checkCalls(file, ast, catalogs) {
  const rows = [];
  function translate(node) {
    const callee = node.expression;
    const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : '';
    const key = node.arguments[0];
    if (!translateCall.test(name) || !key || !ts.isStringLiteralLike(key) || !isCopy.test(key.text)) return;
    const location = { ...locate(ast, key.getStart(ast)) };
    const label = JSON.stringify([symbolAt(node), key.text]);
    for (const [locale, catalog] of catalogs) {
      if ((locale !== 'en' || semanticKey.test(key.text)) && !catalog.entries.has(key.text)) {
        rows.push(finding('i18n/missing-key', file, `${locale}:${label}`, { ...location, message: `Missing ${locale} translation for ${JSON.stringify(key.text)}.` }));
      }
    }
    const expected = placeholders(key.text);
    const args = node.arguments[1];
    if (!expected.length || (args && !ts.isObjectLiteralExpression(args))) return;
    const names = new Set(args?.properties.map((prop) => prop.name?.text));
    if (args?.properties.some(ts.isSpreadAssignment)) return;
    for (const missing of expected.filter((name) => !names.has(name))) rows.push(finding('i18n/call-placeholder', file, `${label}:${missing}`, {
      ...location, message: `Pass {${missing}} to the translator.`,
    }));
  }
  function visit(node) {
    if (ts.isCallExpression(node)) translate(node);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return rows;
}

export function scanI18n(root, files) {
  const catalogs = assembledCatalogs(root);
  const findings = [];
  const hard = [];
  let rendererFiles = 0;
  let catalogEntries = 0;
  for (const [locale, { entries }] of catalogs) {
    for (const [key, value] of entries) {
      catalogEntries++;
      if (typeof value.text !== 'string') throw new Error(`Non-string translation for ${locale}:${key}`);
      const expected = placeholders(key);
      const actual = placeholders(value.text);
      if (expected.join(',') !== actual.join(',')) {
        const file = value.file.includes('/node_modules/') || value.file.startsWith('node_modules/') ? 'apps/desktop/src/renderer/i18n/dictionaries.ts' : value.file;
        findings.push(finding('i18n/catalog-placeholder', file, JSON.stringify([locale, key, expected, actual]), {
          line: value.line, column: value.column, message: `Expected placeholders [${expected}], found [${actual}] for ${locale}:${key}.`,
        }));
      }
    }
  }
  for (const file of files) {
    if (!rendererSource.test(file) || !/\.[cm]?[jt]sx?$/u.test(file) || nonproduction.test(file)) continue;
    rendererFiles++;
    const ast = parseSource(file, readSource(root, file));
    if (/\.[jt]sx$/u.test(file)) {
      const previouslyChecked = desktopRenderer.test(file) && file.startsWith('apps/desktop/src/renderer/') && file.endsWith('.tsx');
      (previouslyChecked ? hard : findings).push(...scanCopy(file, ast));
    }
    findings.push(...checkCalls(file, ast, catalogs));
  }
  return { findings, hard, stats: { rendererFiles, catalogEntries } };
}
