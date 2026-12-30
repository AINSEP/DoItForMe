/** Finds every component that renders a dialog, so the parity gate can require a command or an exemption for it. */
import ts from 'typescript';

import { walk } from './parity-inventory.ts';

const dialogTags = new Set(['dialog', 'Dialog', 'WorkspaceDialog', 'PageDialog', 'SlideModal', 'SigningDialog', 'RecordingDialog', 'ConfirmDialog', 'WorkspaceConfirmation']);
export const dialogSources = [
  'apps/desktop/src/renderer/**/*.tsx', 'features/*/src/**/*.tsx', 'plugins/agent/*/src/**/*.tsx', 'packages/*/src/**/*.tsx',
];

function isDialog(node: ts.Node) {
  if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
    return dialogTags.has(node.tagName.getText().split('.').at(-1)!);
  }
  return ts.isJsxAttribute(node) && node.name.getText() === 'role'
    && Boolean(node.initializer && /^["'](?:alert)?dialog["']$/u.test(node.initializer.getText()));
}

function declarationName(statement: ts.Statement) {
  if (ts.isFunctionDeclaration(statement)) return statement.name?.text ?? 'default';
  if (ts.isVariableStatement(statement)) return statement.declarationList.declarations[0]!.name.getText();
  return 'module';
}

/** One `dialog <file>#<component>` key for each top-level declaration that renders a dialog. */
export function dialogKeys(sources: ts.SourceFile[], name: (source: ts.SourceFile) => string) {
  const keys = new Set<string>();
  for (const source of sources) {
    for (const statement of source.statements) {
      walk(statement, (node) => {
        if (isDialog(node)) keys.add(`dialog ${name(source)}#${declarationName(statement)}`);
      });
    }
  }
  return keys;
}
