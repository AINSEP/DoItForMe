import ts from 'typescript';
import { locate, parseSource, readSource } from './guard-source.mjs';

// These apply and validation modules translate expected failures at their origin.
const validation = /^features\/documents\/src\/(?:tools\/pdf\/|adapters\/pdf\/|core\/pdf-signing-service\.)/u;

export function scanCommandInput(root, files) {
  return files.filter((file) => validation.test(file) && file.endsWith('.ts') && !file.endsWith('.test.ts')).flatMap((file) => {
    const ast = parseSource(file, readSource(root, file));
    const findings = [];
    function visit(node) {
      if (ts.isThrowStatement(node) && node.expression && ts.isNewExpression(node.expression) &&
          ['Error', 'TypeError', 'RangeError'].includes(node.expression.expression.getText(ast))) {
        const { line } = locate(ast, node.getStart(ast));
        findings.push(`${file}:${line} Use a typed input refusal for a caller-fixable PDF failure.`);
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
    return findings;
  });
}
