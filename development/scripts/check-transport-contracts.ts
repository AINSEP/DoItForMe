import { globSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { addPdfCommandIds } from './lib/pdf-command-ids.ts';
import { walk } from './parity-inventory.ts';

const root = path.resolve(import.meta.dirname, '../..');
const app = 'apps/desktop/src';
const main = globSync(`${app}/{main,features}/**/*.ts`, { cwd: root })
  .filter((file) => !file.endsWith('.test.ts') && (!file.includes('/features/') || file.includes('/main/')));
const featureTools = globSync('features/*/src/tools/**/*.ts', { cwd: root }).filter((file) => !file.endsWith('.test.ts'));
const preload = [`${app}/preload/preload.cts`, `${app}/preload/control-banner.cts`, `${app}/preload/sticky-window.cts`];
const browser = globSync(`${app}/renderer/web/browser-bridge*.ts`, { cwd: root });
const program = ts.createProgram([...main, ...featureTools, ...preload, ...browser].map((file) => path.join(root, file)), {
  module: ts.ModuleKind.NodeNext, strict: true, allowImportingTsExtensions: true, noEmit: true, skipLibCheck: true,
  customConditions: ['@difm/source'],
});
const checker = program.getTypeChecker();
const source = (file: string) => program.getSourceFile(path.join(root, file))!;
const wire = /^difm:[a-z0-9-]+:[a-z0-9-]+$/u;
const migrated = /^difm:(?:(?:chat|pdf|notes|action-items|phone-runs|event-links):|(?:decks|sheets|views):request$|library:(?:request|drop|changed|delete-document|get-document|image|import|list|preview)$)/u;

function strings(type: ts.Type): string[] {
  if (type.isUnion()) return type.types.flatMap(strings);
  return type.isStringLiteral() ? [type.value] : [];
}

function values(node: ts.Expression | undefined) {
  if (!node) return [];
  if (ts.isStringLiteralLike(node)) return [node.text];
  return strings(checker.getTypeAtLocation(node));
}

function inspect(file: string, read: (node: ts.Node) => void) { walk(source(file), read); }

// Every contract is compared, even after one fails.
function fail(message: string) {
  console.error(message);
  process.exitCode = 1;
}

function same(label: string, actual: Iterable<string>, expected: Iterable<string>) {
  const want = new Set(expected);
  const got = new Set(actual);
  const missing = [...want].filter((item) => !got.has(item)).sort();
  const extra = [...got].filter((item) => !want.has(item)).sort();
  if (missing.length || extra.length) fail(`${label}. Missing [${missing}]. Extra [${extra}].`);
}

function calls(files: string[], receiver: RegExp, methods: RegExp) {
  const result = new Set<string>();
  for (const file of files) inspect(file, (node) => {
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return;
    const { name, expression } = node.expression;
    if (!receiver.test(expression.getText()) || !methods.test(name.text)) return;
    for (const value of values(node.arguments[0])) if (wire.test(value)) result.add(value);
  });
  return result;
}

function declaration(file: string, name: string) {
  let found: ts.Expression | undefined;
  inspect(`${app}/main/composition/transport/${file}.ts`, (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText() === name) found = node.initializer;
  });
  if (!found) throw new Error(`Missing transport declaration ${file}.${name}.`);
  return checker.getTypeAtLocation(found);
}

function tuple(type: ts.Type) {
  if (!checker.isTupleType(type)) throw new Error('Transport mappings must be statically enumerable tuples.');
  return checker.getTypeArguments(type as ts.TypeReference);
}

function mappingRows(file: string, name: string) {
  return tuple(declaration(file, name)).map((row) => {
    const [channel, id] = tuple(row);
    if (!channel?.isStringLiteral() || !id?.isStringLiteral()) throw new Error(`Nonliteral mapping in ${name}.`);
    return [channel.value, id.value] as const;
  });
}

function commandIds() {
  const found = new Set<string>();
  for (const file of [...main, ...featureTools]) inspect(file, (node) => {
    if (!ts.isObjectLiteralExpression(node)) return;
    const fields = new Map(node.properties.flatMap((field) => ts.isPropertyAssignment(field)
      ? [[field.name.getText(), field.initializer] as const] : []));
    if (!fields.has('risk') || !fields.has('input')) return;
    for (const id of values(fields.get('id'))) found.add(id);
  });
  addPdfCommandIds({ visible: found, hidden: found });
  return found;
}

function browserChannels() {
  const channels = new Set<string>();
  for (const file of browser) inspect(file, (node) => {
    if (!ts.isCallExpression(node) || node.expression.getText() !== 'call') return;
    const request = node.arguments[0];
    if (!request || !ts.isObjectLiteralExpression(request)) return;
    for (const field of request.properties) if (ts.isPropertyAssignment(field) && field.name.getText() === 'channel') {
      for (const channel of values(field.initializer)) if (migrated.test(channel)) channels.add(channel);
    }
  });
  return channels;
}

const chat = mappingRows('chat', 'chatCommandRoutes');
const pdf = mappingRows('pdf', 'pdfCommandRoutes');
const finish = tuple(declaration('pdf', 'finishSigningRoute')).flatMap(strings);
if (finish.length !== 2) throw new Error('Could not resolve the PDF finish projection.');
const libraryFile = `${app}/main/composition/transport/library.ts`;
const libraryRequests = declaration('library', 'libraryCommandAliases').getProperties().flatMap((property) =>
  strings(checker.getTypeOfSymbolAtLocation(property, source(libraryFile))));
const library = [...calls([libraryFile], /^ipc$/u, /^handle(?:Port|Ipc)$/u)];
const libraryCommands = [...libraryRequests, ...strings(declaration('library', 'libraryDropCommand'))];
if (!libraryRequests.length || libraryCommands.length !== new Set(libraryCommands).size || library.length !== 2) {
  throw new Error('Expected a literal command per Library action and two checked compatibility mounts.');
}
const notes = mappingRows('notes-office', 'notesCommandRoutes');
const notesFile = `${app}/main/composition/transport/notes-office.ts`;
const noteMutations = declaration('notes-office', 'notesMutationCommands').getProperties().flatMap((property) =>
  strings(checker.getTypeOfSymbolAtLocation(property, source(notesFile))));
const noteMutationChannel = [...calls([notesFile], /^ipc$/u, /^handlePort$/u)];
if (noteMutationChannel.length !== 1 || !noteMutations.length || new Set(noteMutations).size !== noteMutations.length) {
  throw new Error('Expected a literal command per Notes mutation on the checked mutation wire.');
}
const phoneFile = `${app}/main/composition/transport/phone.ts`;
const phoneCommands = declaration('phone', 'phoneCommandAliases').getProperties().flatMap((property) =>
  strings(checker.getTypeOfSymbolAtLocation(property, source(phoneFile))));
const phoneChannel = [...calls([phoneFile], /^ipc$/u, /^handlePort$/u)];
if (phoneChannel.length !== 1 || !phoneCommands.length || new Set(phoneCommands).size !== phoneCommands.length) {
  throw new Error('Expected a distinct command per Phone action on the checked queue wire.');
}
const documentsFile = `${app}/main/composition/slices/documents.ts`;
const documentChannels = [...calls([documentsFile], /^ipc$/u, /^handlePort$/u)];
same('Checked Documents compatibility wires', documentChannels, ['difm:decks:request', 'difm:sheets:request']);
const viewsFile = `${app}/main/composition/slices/views-design.ts`;
const viewChannels = [...calls([viewsFile], /^ipc$/u, /^handlePort$/u)];
same('Checked Views compatibility wire', viewChannels, ['difm:views:request']);
const eventLinksFile = `${app}/main/composition/bridges/task-event-settings.ts`;
const eventLinkChannels = [...calls([eventLinksFile], /^checked$/u, /^handlePort$/u)];
same('Checked Event links wires', eventLinkChannels, ['difm:event-links:request', 'difm:event-links:reveal']);
const routes = [...chat, ...pdf, finish as [string, string], ...notes];
const streams = [...tuple(declaration('chat', 'electronChatDelivery')).flatMap(strings), 'difm:chat:live-document'];
const mounted = new Set([...routes.map(([channel]) => channel), ...streams, ...library, ...noteMutationChannel, ...phoneChannel, ...documentChannels, ...viewChannels, ...eventLinkChannels]);
if (mounted.size !== routes.length + streams.length + library.length + noteMutationChannel.length + phoneChannel.length + documentChannels.length + viewChannels.length + eventLinkChannels.length) throw new Error('Duplicate migrated transport channel.');
const ids = commandIds();
for (const [channel, id] of routes) if (!ids.has(id)) fail(`${channel} maps to missing command ${id}.`);
for (const id of libraryCommands) if (!ids.has(id)) fail(`Missing Library command ${id}.`);
for (const id of noteMutations) if (!ids.has(id)) fail(`Missing Notes mutation command ${id}.`);
for (const id of phoneCommands) if (!ids.has(id)) fail(`Missing Phone command ${id}.`);
const invokes = calls(preload, /^ipcRenderer$/u, /^invoke$/u);
same('Migrated IPC vs sandboxed preload', mounted, [...invokes].filter((channel) => migrated.test(channel)));
// Browser-native public links depend on the active click. Start/stop/detach are the separate AG-UI SSE delivery.
// One-time signing-secret reveal belongs to the native desktop renderer.
const outsideBrowserRpc = new Set([...streams.slice(0, -1), 'difm:chat:open-public-link', 'difm:event-links:reveal']);
same('Migrated browser RPC', browserChannels(), [...mounted].filter((channel) => !outsideBrowserRpc.has(channel)));
const events = [...calls(preload, /^ipcRenderer$/u, /^on$/u)].filter((channel) => migrated.test(channel));
same('Migrated preload listener teardown', [...calls(preload, /^ipcRenderer$/u, /^removeListener$/u)].filter((channel) => migrated.test(channel)), events);
const direct = calls(main, /(?:^|\.)ipcMain$/u, /^handle$/u);
same('Migrated channels must not register a second IPC handler', [...direct].filter((channel) => migrated.test(channel)), []);
const appData = new Set<string>();
for (const file of ['app-data-ipc.ts', 'saved-charts.ts']) inspect(`${app}/main/${file}`, (node) => {
  if (!ts.isObjectLiteralExpression(node) || !node.properties.some((field) => field.name?.getText() === 'action')) return;
  for (const field of node.properties) if (ts.isPropertyAssignment(field) && field.name.getText() === 'channel') {
    for (const channel of values(field.initializer)) if (wire.test(channel)) appData.add(channel);
  }
});
const checkedLegacy = [
  'external-mcp-ipc.ts', 'memory/ipc.ts', 'plugins/ipc.ts', 'plugins/skill-learning-ipc.ts',
  'scheduler-wiring.ts', 'tasks/ipc.ts', 'trash/ipc.ts',
].map((file) => `${app}/main/${file}`);
const checked = calls(checkedLegacy, /^ipc$/u, /^handleIpc$/u);
same('Checked legacy IPC must not duplicate a mounted handler', [...checked].filter((channel) => direct.has(channel) || mounted.has(channel)), []);
const observability = calls([`${app}/main/composition/diagnostics/observability-routes.ts`], /^ipc$/u, /^handlePort$/u);
same('Checked desktop observability wire', observability, ['difm:observability:request']);
const remaining = new Set([...direct, ...checked, ...appData, ...observability]);
same('Concrete sandboxed preload invokes', [...mounted, ...remaining], invokes);
const stickyPreload = preload.filter((file) => file.endsWith('/sticky-window.cts'));
same('Scoped sticky preload invokes', calls(stickyPreload, /^ipcRenderer$/u, /^invoke$/u),
  ['difm:stickies:window-read', 'difm:stickies:window-edit', 'difm:stickies:window-close']);
same('Scoped sticky preload event teardown', calls(stickyPreload, /^ipcRenderer$/u, /^removeListener$/u),
  calls(stickyPreload, /^ipcRenderer$/u, /^on$/u));
same('One-way native channels', calls(main, /(?:^|\.)ipcMain$/u, /^on$/u), calls(preload, /^ipcRenderer$/u, /^send$/u));
console.log(`Transport contracts: ${routes.length} command aliases, ${libraryCommands.length} Library action aliases across ${library.length} wires, ${streams.length} lifecycle/continuation channels, ${noteMutations.length} Notes mutation aliases, ${phoneCommands.length} Phone action aliases, ${events.length} preload event lifecycles, ${remaining.size} legacy invokes.`);

if (process.argv.includes('--inventory')) {
  for (const file of main) {
    const channels = calls([file], /(?:^|\.)ipcMain$|^ipc$/u, /^(?:handle|on|handleIpc|handlePort)$/u);
    if (channels.size) console.log(`${file.replace(app + '/', '')}\t${[...channels].sort().join(', ')}`);
  }
  console.log('app-data shared handlers\t' + [...appData].sort().join(', '));
}
