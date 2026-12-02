import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const root = fileURLToPath(new URL('../src/renderer/', import.meta.url));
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

function checkFile(relativePath) {
  const file = ts.createSourceFile(relativePath, readFileSync(path.join(root, relativePath), 'utf8'),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const diagnostics = [];
  const report = (node, value) => {
    const message = value.trim().replace(/\s+/gu, ' ');
    if (!isCopy.test(message)) return;
    const { line, character } = file.getLineAndCharacterOfPosition(node.getStart(file));
    diagnostics.push(`src/renderer/${relativePath}:${line + 1}:${character + 1} Use a catalog for ${JSON.stringify(message)}`);
  };
  const visit = (node) => {
    if (ts.isJsxText(node)) report(node, node.text);
    if (ts.isJsxAttribute(node) && node.initializer && textProp.test(node.name.getText(file))) {
      const text = ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer;
      if (text) checkExpression(text, report);
    }
    if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) {
      checkExpression(node.expression, report);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return diagnostics;
}

const diagnostics = readdirSync(root, { recursive: true })
  .filter((file) => file.endsWith('.tsx') && !file.endsWith('.test.tsx'))
  .sort()
  .flatMap(checkFile);
if (diagnostics.length) {
  console.error(diagnostics.join('\n'));
  process.exitCode = 1;
}
