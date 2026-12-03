import { readFileSync } from 'node:fs';
import path from 'node:path';

const baseline = JSON.parse(readFileSync(new URL('../../development/parity/renderer-effects-baseline.json', import.meta.url)));
const bridgeContracts = /\/src\/contracts\//u;
const read = /^(?:on[A-Z]|get|list|read|load|search|find|inspect|preview|detect|state|status|references|inventory|history|backlinks|links|resolve|catalog|preferences|report|is[A-Z])/u;
const queryActions = new Set(['list', 'get', 'read', 'open', 'status', 'history', 'review', 'preview', 'preferences',
  'inbox', 'context', 'detail', 'audit', 'retention', 'apps', 'ocr-state', 'ocr-preview', 'mediaState',
  'templateSearch', 'widgetSearch', 'pluginPages', 'editorOpen', 'editorSelection', 'resolve', 'links', 'tags', 'references']);
const rawPorts = new Set(['ipcRenderer', 'fetch', 'sendBeacon', 'localStorage.setItem', 'localStorage.removeItem', 'localStorage.clear']);
const adapters = new Set(['bridge.ts', 'web/browser-bridge.ts', '../features/command-gate/renderer/index.ts']);

function name(node) {
  if (node?.type === 'Identifier') return node.name;
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
}

function argumentAction(node) {
  const property = node?.properties?.find((item) => ['type', 'action', 'operation', 'id'].includes(name(item.key)));
  const action = name(property?.value);
  return property?.value.type === 'Literal' ? action : '*';
}

function typeDeclaredInContract(checker, receiver, method, map) {
  const at = map.get(receiver);
  const field = checker.getNonNullableType(checker.getTypeAtLocation(at)).getProperty(method);
  return field?.declarations?.some((decl) => bridgeContracts.test(decl.getSourceFile().fileName)) &&
    checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(field, at)).getCallSignatures().length > 0;
}

function qualified(node) {
  return node?.type === 'MemberExpression' ? `${qualified(node.object)}.${name(node.property)}` : name(node);
}

function rawEffect(node) {
  const callee = node.callee;
  if (callee.type === 'Identifier') return rawPorts.has(callee.name) ? callee.name : undefined;
  const receiver = qualified(callee.object)?.replace(/^(?:globalThis|window)\./u, '');
  const method = name(callee.property);
  const member = `${receiver}.${method}`;
  if (rawPorts.has(member)) return member;
  if (receiver === 'ipcRenderer' || ['window', 'globalThis'].includes(receiver) && method === 'fetch') return member;
  if (method === 'dispatchEvent' && node.arguments[0]?.callee?.name === 'CustomEvent') return `event:${name(node.arguments[0].arguments[0]) ?? '*'}`;
}

function propertyEffect(node, checker, map) {
  if (node.type !== 'MemberExpression') return;
  if (node.parent.type === 'AssignmentExpression' && node.parent.left === node && name(node.property) === 'download') return 'download';
  const method = name(node.property);
  if (!method || !typeDeclaredInContract(checker, node.object, method, map)) return;
  const call = node.parent.type === 'CallExpression' && node.parent.callee === node ? node.parent : undefined;
  if (method === 'request') {
    const action = argumentAction(call?.arguments[0]);
    return queryActions.has(action) ? undefined : `bridge.request/${action}`;
  }
  if (method === 'invoke') {
    // The authenticated bridge's invoke envelope is restricted to the typed adapter.
    return 'bridge.invoke';
  }
  return read.test(method) && !['openPublicLink', 'readSelection', 'resolveFiles'].includes(method) ? undefined : `bridge.${method}`;
}

export default {
  meta: {
    schema: [],
    messages: { bypass: 'Use the typed command port for this effect ({{effect}}).' },
  },
  create(context) {
    const file = path.relative(path.resolve(import.meta.dirname, 'src/renderer'), context.filename).split(path.sep).join('/');
    if (adapters.has(file)) return {};
    const { program, esTreeNodeToTSNodeMap } = context.sourceCode.parserServices;
    const checker = program.getTypeChecker();
    const counts = new Map();
    const check = (node, effect) => {
      if (!effect) return;
      const count = (counts.get(effect) ?? 0) + 1;
      counts.set(effect, count);
      if (count > (baseline[file]?.[effect] ?? 0)) context.report({ node, messageId: 'bypass', data: { effect } });
    };
    return {
      CallExpression: (node) => check(node, rawEffect(node)),
      MemberExpression: (node) => check(node, propertyEffect(node, checker, esTreeNodeToTSNodeMap)),
    };
  },
};
