import path from 'node:path';
import ts from 'typescript';

const app = 'apps/desktop/src';
const multiplexers = {
  'action-modes:request': ['packages/contracts/src/action-modes.ts', 'actionModeRequest', 'action'],
  'api-keys:request': ['packages/contracts/src/api-keys.ts', 'apiKeyRequest', 'action'],
  'app:change-chart': ['packages/contracts/src/saved-charts.ts', 'chartChanges', 'action'],
  'app:change-sidebar': ['packages/contracts/src/sidebar.ts', 'sidebarRequest', 'action'],
  'app:change-sidebar/move': ['packages/contracts/src/sidebar.ts', 'sidebarMove', 'kind'],
  'audio:request': ['packages/contracts/src/audio.ts', 'audioRequest', 'action'],
  'calendar:request': ['main/composition/slices/calendar.ts', 'request', 'action'],
  'chat:live-document': ['packages/contracts/src/live-document.ts', 'liveDocumentCall', 'type'],
  'commands:invoke': ['packages/contracts/src/renderer-command.ts', 'rendererCommandCall', 'id'],
  'computer-use:request': ['main/computer-use/wiring.ts', 'request', 'type'],
  'decks:request': ['packages/contracts/src/slides.ts', 'deckRequest', 'type'],
  'files:request': ['packages/contracts/src/files.ts', 'filesRequest', 'type'],
  'library:request': ['features/library-media/src/tools/renderer.ts', 'requestInput', 'type'],
  'logins:request': ['packages/contracts/src/logins.ts', 'loginManage', 'action'],
  'mcp:add': ['packages/contracts/src/external-mcp.ts', 'mcpSourceInput', 'transport'],
  'memory:mutate': ['features/chat/src/tools/memory-schemas.ts', 'memoryMutationInput', 'action'],
  'messaging:request': ['contracts/messaging.ts', 'messagingRequest', 'action'],
  'notes:mutate': ['packages/contracts/src/notes.ts', 'notesMutation', 'operation'],
  'notifications:request': ['contracts/notifications.ts', 'notificationRequest', 'action'],
  'pdf:sign-update': ['features/documents/node_modules/@jini-ai/office/dist/pdf/tools/signing-schemas.d.ts', 'updateSigning', 'change.action'],
  'phone-runs:request': ['packages/contracts/src/phone-runs.ts', 'phoneRunRequest', 'action'],
  'plugins:control-settings': ['packages/contracts/src/plugin-control.ts', 'pluginControlRequest', 'type'],
  'recording:request': ['packages/contracts/src/recording.ts', 'recordingRequest', 'action'],
  'schedules:request': ['packages/contracts/src/task-schedules.ts', 'scheduleAction', 'action'],
  'sheets:request': ['features/documents/src/tools/sheets/local.ts', 'sheetRequest', 'type'],
  'skills:request': ['packages/contracts/src/skills.ts', 'skillRequest', 'action'],
  'tasks:execute': ['packages/contracts/src/task-execution.ts', 'taskExecutionInput', 'action'],
  'tasks:save-reference': ['packages/contracts/src/task-records.ts', 'referenceWriteInput', 'kind'],
  'trash:request': ['main/trash/ipc.ts', 'request', 'action'],
  'views:request': ['contracts/views.ts', 'viewRequest', 'type'],
  'views:request/office': ['packages/contracts/src/office.ts', 'officeCommand', 'type'],
  'views:request/patch': ['contracts/views.ts', 'viewPatch', 'op'],
  'views:request/editorPatch': ['contracts/embedded-editors.ts', 'embeddedPatch', 'op'],
  'views:request/recordWrite': ['packages/contracts/src/records.ts', 'recordMutation', 'operation'],
} as const;

export function walk(node: ts.Node, visit: (node: ts.Node) => void) {
  visit(node);
  node.forEachChild((child) => walk(child, visit));
}

function branches(type: ts.Type): ts.Type[] {
  return type.isUnion() ? type.types.flatMap(branches) : [type];
}

function strings(type: ts.Type) {
  return branches(type).flatMap((value) => value.isStringLiteral() ? [value.value] : []);
}

export function analyzeContracts(root: string, files: string[]) {
  // A schema that ships inside a package is not among the app's sources.
  const packaged = Object.values(multiplexers).map(([file]) => file).filter((file) => file.includes('/node_modules/'));
  const program = ts.createProgram([...files, ...packaged].map((file) => path.join(root, file)), {
    module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, strict: true,
    allowImportingTsExtensions: true, noEmit: true, skipLibCheck: true, customConditions: ['@difm/source'],
    // Parity runs before the workspace builds, so resolve command schemas from source.
    baseUrl: root,
    paths: {
      '@difm/*': ['packages/*/src/index.ts', 'features/*/src/core/index.ts'],
      '@difm/*/tools': ['features/*/src/tools/index.ts'],
      '@difm/memory/model': ['packages/memory/src/model.ts'],
    },
  });
  const checker = program.getTypeChecker();
  const source = (file: string) => program.getSourceFile(path.join(root, file))!;
  const property = (type: ts.Type, key: string, at: ts.Node) => {
    const field = type.getProperty(key);
    return field && checker.getTypeOfSymbolAtLocation(field, field.valueDeclaration ?? at);
  };

  const schemaActions = ([file, symbol, field]: readonly [string, string, string]) => {
    let actions: string[] = [];
    walk(source(/^(?:packages\/|features\/[^/]+\/(?:src|node_modules)\/)/u.test(file) ? file : `${app}/${file}`), (node) => {
      if (!ts.isVariableDeclaration(node) || node.name.getText() !== symbol) return;
      const type = property(checker.getTypeAtLocation(node.name), '_output', node);
      if (!type) return;
      const discriminators = field.split('.').reduce<ts.Type[]>((types, key) => types.flatMap((parent) =>
        branches(parent).flatMap((branch) => property(branch, key, node) ?? [])), [type]);
      if (discriminators.some((value) => branches(value).some((branch) => !branch.isStringLiteral()))) {
        throw new Error(`The ${file} ${symbol} discriminator ${field} must contain only string literals.`);
      }
      actions = discriminators.flatMap(strings);
    });
    if (!actions.length) throw new Error(`Could not inventory ${file} ${symbol}.`);
    return new Set(actions);
  };

  function values(node: ts.Expression | undefined): string[] {
    if (!node) return [];
    if (ts.isTemplateExpression(node)) return node.templateSpans.reduce((prefixes, span) =>
      prefixes.flatMap((prefix) => values(span.expression).map((name) => prefix + name + span.literal.text)), [node.head.text]);
    if (ts.isStringLiteralLike(node)) return [node.text];
    if (ts.isParenthesizedExpression(node)) return values(node.expression);
    if (ts.isConditionalExpression(node)) return [...values(node.whenTrue), ...values(node.whenFalse)];
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      return values(node.left).flatMap((left) => values(node.right).map((right) => left + right));
    }
    return strings(checker.getTypeAtLocation(node));
  }

  const toolVisibility = (candidateFiles: string[]) => {
    const visible = new Set<string>();
    const hidden = new Set<string>();
    for (const file of candidateFiles) {
      walk(source(file), (node) => {
        if (!ts.isObjectLiteralExpression(node)) return;
        const fields = new Map(node.properties.flatMap((field) => {
          if (ts.isPropertyAssignment(field)) return [[field.name.getText(), field.initializer] as const];
          if (ts.isShorthandPropertyAssignment(field)) return [[field.name.text, field.name] as const];
          return [];
        }));
        if (!fields.has('id') || !fields.has('risk') || !(fields.has('input') || fields.has('inputSchema'))) return;
        const native = node.properties.some((field) => ts.isSpreadAssignment(field) && field.expression.getText() === 'nativeOutput');
        const flag = fields.get('uiOnly');
        for (const id of values(fields.get('id'))) {
          const isHidden = native || flag?.kind === ts.SyntaxKind.TrueKeyword ||
            (flag && flag.kind !== ts.SyntaxKind.FalseKeyword && id !== 'memory.delete' && id !== 'memory.pin' && id !== 'memory.edit');
          (isHidden ? hidden : visible).add(id);
        }
      });
    }
    const memory = schemaActions(multiplexers['memory:mutate']);
    for (const action of memory) (action === 'delete' || action === 'pin' || action === 'edit' ? visible : hidden).add(`memory.${action}`);
    // Native view commands are registered from the same schema that drives the IPC dispatcher.
    const savedIds = new Set<string>();
    walk(source('features/views-design/src/tools/views/commands.ts'), (node) => {
      if (!ts.isVariableDeclaration(node) || node.name.getText() !== 'savedViewCommandIds' || !node.initializer) return;
      const type = checker.getTypeAtLocation(node.initializer);
      for (const key of type.getProperties()) savedIds.add(key.name);
    });
    for (const type of schemaActions(multiplexers['views:request'])) {
      if (type !== 'delete' && type !== 'editorExport' && !savedIds.has(type)) hidden.add(type === 'get' ? 'view.readLocal' : `view.${type}`);
    }
    return { visible, hidden };
  };

  return {
    toolVisibility,
    ipcActions: () => Object.entries(multiplexers).flatMap(([channel, schema]) =>
      [...schemaActions(schema)].map((action) => `ipc difm:${channel}/${action}`)),
  };
}
