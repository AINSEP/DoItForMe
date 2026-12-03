/** Desktop adaptation of Tovu's route/tool parity gate. Reads app contracts without starting a profile. */
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { z } from 'zod';
import { DIFM_PANELS, taskTypePanels } from '../../apps/desktop/src/renderer/nav/panels.ts';
import { libraryRouteAliases } from '../../apps/desktop/src/renderer/pages/library/panels.ts';
import { customPanel, viewPanels, viewsPanel } from '../../apps/desktop/src/renderer/views/routes.ts';
import { readWorkspaceContext, sectionsFor } from '../../apps/desktop/src/contracts/workspace-context.ts';

import { legacyAliases } from '../../apps/desktop/src/main/commands/aliases.ts';

const root = path.resolve(import.meta.dirname, '../..');
const app = 'apps/desktop/src/';
function source(file: string) {
  return ts.createSourceFile(file, readFileSync(path.join(root, file), 'utf8'), ts.ScriptTarget.Latest, true);
}
function walk(node: ts.Node, visit: (node: ts.Node) => void) {
  visit(node);
  node.forEachChild((child) => walk(child, visit));
}
function files(pattern: string) {
  return globSync(pattern, { cwd: root }).filter((file) => !file.endsWith('.test.ts')).sort();
}
function literals(node: ts.Node, pattern: RegExp) {
  const values = new Set<string>();
  walk(node, (child) => {
    if (ts.isStringLiteralLike(child) && pattern.test(child.text)) values.add(child.text);
  });
  return values;
}

function rendererRoutes() {
  const routes = new Set<string>();
  for (const panel of [...DIFM_PANELS, viewsPanel, customPanel]) {
    routes.add(`route /${panel.id}`);
    const context = readWorkspaceContext(`#/${panel.id}`);
    for (const tab of context ? sectionsFor(context.page) : []) routes.add(`route /${panel.id}?tab=${tab}`);
  }
  for (const [alias] of libraryRouteAliases) {
    routes.add(`route /${alias}`);
    routes.add(`route /${alias}/:id`);
  }
  const examples = [{ id: ':type', plural: 'Types', installed: true, enabled: true }];
  for (const panel of taskTypePanels({ types: examples as Parameters<typeof taskTypePanels>[0]['types'] })) routes.add(`route /${panel.id}`);
  const pinned = [{ id: ':id', title: 'View', pinned: true }];
  for (const panel of viewPanels(pinned as Parameters<typeof viewPanels>[0])) routes.add(`route /${panel.id}`);
  for (const route of ['/', '/chat?conversation=:id', '/chat?conversation=:id&message=:id', '/schedules?run=:cursor', '/library/:id', '/library-media/:id', '/files', '/files/:id', '/folders/:id', '/files?folder=:id', '/files?all=1', '/office-docs?id=:id', '/office-sheets?id=:id', '/pdfs/:id', '/pdfs/:id/sign', '/notes/:id', '/tasks/:id', '/tasks?task=:id', '/work-inbox?task=:id', '/work-inbox?phoneRun=:id', '/tasks-:type?task=:id', '/views?view=:id']) {
    routes.add(`route ${route}`);
  }
  for (const origin of ['', 'folder=:id']) {
    const query = new URLSearchParams(origin);
    for (const [item, viewer] of [[false, false], [true, false], [false, true], [true, true]]) {
      const params = new URLSearchParams(query);
      if (item) params.set('item', ':key');
      if (viewer) params.set('tab', 'viewer');
      const suffix = decodeURIComponent(params.toString());
      if (suffix) routes.add(`route /folders?${suffix}`);
    }
  }
  return routes;
}

const unions = [
  ['difm:files:request', 'features/files/contracts/index.ts', 'filesRequest', 'type'],
  ['difm:library:request', 'main/library/ipc.ts', 'command', 'type'],
  ['difm:sheets:request', 'main/sheets/ipc.ts', 'command', 'type'],
  ['difm:notes:mutate', 'main/notes/ipc.ts', 'mutation', 'operation'],
  ['difm:memory:mutate', 'contracts/memory.ts', 'MemoryMutation', 'action'],
  ['difm:schedules:request', 'contracts/schedules.ts', 'scheduleAction', 'action'],
  ['difm:messaging:request', 'contracts/messaging.ts', 'messagingRequest', 'action'],
  ['difm:notifications:request', 'contracts/notifications.ts', 'notificationRequest', 'action'],
  ['difm:skills:request', 'contracts/skills.ts', 'skillRequest', 'action'],
  ['difm:phone-runs:request', 'contracts/phone-runs.ts', 'phoneRunRequest', 'action'],
  ['difm:views:request', 'contracts/views.ts', 'viewRequest', 'type'],
] as const;

function subactions(file: string, symbol: string, field: string) {
  const actions = new Set<string>();
  walk(source(app + file), (node) => {
    if (!(ts.isVariableDeclaration(node) || ts.isTypeAliasDeclaration(node)) || node.name.getText() !== symbol) return;
    walk(node, (property) => {
      if (!(ts.isPropertyAssignment(property) || ts.isPropertySignature(property)) || property.name.getText() !== field) return;
      for (const value of literals(property, /^[a-z][A-Za-z-]*$/)) actions.add(value);
    });
  });
  if (!actions.size) throw new Error(`Could not inventory ${file} ${symbol}.`);
  return actions;
}

function ipcRoutes() {
  const entries = new Set<string>();
  for (const file of files(`${app}**/*.{ts,tsx,cts}`)) {
    for (const channel of literals(source(file), /^difm:[a-z0-9-]+:[a-z0-9-]+$/)) entries.add(`ipc ${channel}`);
  }
  for (const [channel, file, symbol, field] of unions) {
    for (const action of subactions(file, symbol, field)) entries.add(`ipc ${channel}/${action}`);
  }
  return entries;
}

// Restrict command references to tool declarations and their ID constants.
function commandIds() {
  const candidates = [...files(`${app}main/**/*.ts`), ...files(`${app}features/*/main/**/*.ts`),
    ...files('packages/memory/src/**/*.ts'), app + 'contracts/chat-chart.ts', app + 'main/secret-cards.ts'];
  const commands = new Set<string>();
  const name = /^[a-z][a-zA-Z0-9_.]+$/;
  for (const file of candidates) {
    walk(source(file), (node) => {
      if (ts.isPropertyAssignment(node) && node.name.getText() === 'id' && ts.isStringLiteralLike(node.initializer) && name.test(node.initializer.text)) {
        commands.add(node.initializer.text);
      }
      if (ts.isVariableDeclaration(node) && /(?:Id|Ids)$/.test(node.name.getText()) && node.initializer) {
        for (const id of literals(node.initializer, name)) commands.add(id);
      }
    });
  }
  walk(source('plugins/agent/browser-tab/protocol.mjs'), (node) => {
    if (!ts.isVariableDeclaration(node) || node.name.getText() !== 'commands' || !node.initializer || !ts.isObjectLiteralExpression(node.initializer)) return;
    for (const property of node.initializer.properties) {
      if (property.name && ts.isStringLiteralLike(property.name)) commands.add(property.name.text);
    }
  });
  for (const [alias, command] of Object.entries(legacyAliases)) {
    if (commands.has(command)) commands.add(alias);
  }
  return commands;
}

const classification = z.union([
  z.strictObject({ tools: z.array(z.string().min(1)).min(1), note: z.string().min(1).optional() }),
  z.strictObject({ chatless: z.string().trim().min(1) }),
  z.strictObject({ gap: z.string().trim().min(1) }),
]);
const manifest = z.strictObject({ routes: z.record(z.string(), classification) });
const { routes } = manifest.parse(JSON.parse(readFileSync(path.join(root, 'development/parity/route-tool-parity.json'), 'utf8')));
const live = new Set([...rendererRoutes(), ...ipcRoutes()]);
const commands = commandIds();
let problems = 0;
for (const key of [...live].sort()) {
  const entry = routes[key];
  if (!entry) {
    console.log(`${key}\tUNCLASSIFIED`);
    problems++;
  } else if ('tools' in entry) {
    console.log(`${key}\tChat: ${entry.tools.join(', ')}${entry.note ? ' — ' + entry.note : ''}`);
    for (const tool of entry.tools) {
      if (commands.has(tool)) continue;
      console.error(`  Unknown command: ${tool}`);
      problems++;
    }
  } else {
    console.log(`${key}\t${'chatless' in entry ? 'Excluded: ' + entry.chatless : 'Gap: ' + entry.gap}`);
  }
}
for (const key of Object.keys(routes)) {
  if (live.has(key)) continue;
  console.error(`Stale classification: ${key}`);
  problems++;
}
console.log(`${live.size} routes and IPC actions, ${problems} classification errors.`);
process.exitCode = problems ? 1 : 0;
