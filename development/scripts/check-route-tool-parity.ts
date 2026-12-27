import { observabilityCommandExamples } from '../../apps/desktop/src/main/composition/diagnostics/observability-tools.ts';
import { connectorContentTabs, customPanel, DIFM_PANELS, integrationContentTabs, libraryRouteAliases, readWorkspaceContext, sectionsFor, taskTypePanels, viewPanels, viewsPanel } from '@difm/contracts';
/** Desktop adaptation of Tovu's route/tool parity gate. Reads app contracts without starting a profile. */
import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { z } from 'zod';

import { dialogKeys, dialogSources } from './dialog-inventory.ts';
import { analyzeContracts, walk } from './parity-inventory.ts';
import { guidePageProblems } from './guide-pages.ts';
import { legacyAliases } from '../../apps/desktop/src/main/commands/aliases.ts';
import { registerDeckCommands, registerSlideReview } from '../../features/documents/src/tools/index.ts';

const root = path.resolve(import.meta.dirname, '../..');
const app = 'apps/desktop/src/';
function source(file: string) {
  return ts.createSourceFile(file, readFileSync(path.join(root, file), 'utf8'), ts.ScriptTarget.Latest, true);
}
function files(pattern: string) {
  return globSync(pattern, { cwd: root }).filter((file) => !/\.(?:test|spec)\.[^.]+$|\/testing\//u.test(file)).sort();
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
    const path = panel.path ?? `/${panel.id}`;
    routes.add(`route ${path}`);
    const context = readWorkspaceContext(`#${path}`);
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
  for (const route of [
    '/', '/chat?conversation=:id', '/chat?conversation=:id&message=:id', '/schedules?run=:cursor',
    '/dashboard?notification=:id', '/calendar?date=:date&event=:id',
    '/files', '/files/:id', '/files?all=1', '/files?folder=:id', '/folders/:id',
    '/library/:id', '/library-media/:id', '/pdfs/:id', '/pdfs/:id/sign', '/notes/:id', '/office-docs?id=:id', '/office-sheets?id=:id', '/slides/:id',
    '/slides/:id/present/:mode/:slideId',
    '/action-items?item=:id', '/tasks/:id', '/tasks?task=:id', '/tasks?type=:type', '/tasks?status=:status',
    '/tasks?offset=:offset', '/tasks-:type?offset=:offset', '/tasks?view=needs-you', '/tasks?view=needs-you&offset=:offset', '/tasks?layout=board', '/tasks?panel=references', '/tasks?panel=stickies', '/tasks?panel=stickies&sticky=:id', '/tasks-:type?task=:id', '/tasks-:type?status=:status',
    '/tasks-:type?layout=board', '/tasks-:type?panel=references', '/tasks?view=needs-you&task=:id',
    '/tasks?view=needs-you&type=:type', '/tasks?view=needs-you&status=:status', '/tasks?view=needs-you&queue=phone',
    '/tasks?view=needs-you&phoneRun=:id', '/views?view=:id',
  ]) {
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
    routes.add(`route /folders?${[origin, 'tab=add'].filter(Boolean).join('&')}`);
  }
  return routes;
}

const desktopFiles = files(`${app}**/*.{ts,tsx,cts}`);
const featureSources = files('features/*/src/**/*.{ts,tsx,mts,cts}');
const pluginTools = files('plugins/agent/*/src/tools/**/*.{ts,mts}');
const candidates = [
  ...pluginTools,
  ...files(`${app}main/**/*.ts`), ...files(`${app}features/*/main/**/*.ts`),
  ...featureSources.filter((file) => /\/src\/tools(?:\/|\.[^/]+$)/u.test(file)),
];
const contractFiles = files('packages/contracts/src/**/*.ts');
const wireSources = [...desktopFiles, ...contractFiles, ...featureSources, ...pluginTools];
const inventory = analyzeContracts(root, wireSources);

function ipcRoutes() {
  const entries = new Set<string>();
  for (const file of wireSources) {
    for (const channel of literals(source(file), /^difm:[a-z0-9-]+:[a-z0-9-]+$/)) entries.add(`ipc ${channel}`);
  }
  const actions = inventory.ipcActions();
  const channels = new Set([...entries, ...actions]);
  for (const action of actions) {
    const parent = action.slice(0, action.lastIndexOf('/'));
    if (!channels.has(parent)) throw new Error(`The IPC inventory has no channel or action named ${parent}.`);
  }
  for (const action of actions) entries.add(action);
  for (const action of actions) entries.delete(action.slice(0, action.lastIndexOf('/')));
  return entries;
}

/** The deck commands come from the Slides engine, so they are read by registering them rather than from source. */
function addDeckCommands(visible: Set<string>, hidden: Set<string>) {
  const registry: Parameters<typeof registerSlideReview>[0]['registry'] = {
    register: ({ info }) => { (info.uiOnly ? hidden : visible).add(info.id); },
  };
  const unused = {} as never;
  registerDeckCommands({ registry, store: unused, assets: unused, documents: unused, renderer: unused, exportFile: unused,
    presentations: unused, navigate: unused, setWorkspace: unused });
  registerSlideReview({ registry, store: unused, documents: unused, renderer: unused, markups: unused });
}

function commandIds() {
  const { visible: commands, hidden } = inventory.toolVisibility(candidates);
  addDeckCommands(commands, hidden);
  // These are live A2UI/diagnostics bridges rather than feature action definitions.
  for (const id of ['assistant_render_ui', 'tool_gaps_list']) commands.add(id);
  walk(source('plugins/agent/browser-tab/protocol.mjs'), (node) => {
    if (!ts.isVariableDeclaration(node) || node.name.getText() !== 'commands' || !node.initializer || !ts.isObjectLiteralExpression(node.initializer)) return;
    for (const property of node.initializer.properties) {
      if (property.name && ts.isStringLiteralLike(property.name)) commands.add(property.name.text);
    }
  });
  for (const id of Object.keys(observabilityCommandExamples)) commands.add(id);
  return { commands, hidden };
}

const toolList = z.array(z.string().min(1)).min(1);
const bundledPlugin = z.string().regex(/^[a-z][a-z0-9-]+$/u);
const installed = (name: string) => existsSync(path.join(root, 'plugins/agent', name, 'plugin.json'));
const optionalFields = { plugin: bundledPlugin.optional() };
const classification = z.union([
  z.strictObject({ tools: toolList, note: z.string().min(1).optional(), ...optionalFields,
    pluginTools: z.record(bundledPlugin, toolList).optional() }),
  z.strictObject({ reason: z.enum(['transport', 'human-signature', 'human-secret', 'os-permission', 'human-decision']),
    note: z.string().trim().min(1), assistedBy: toolList.optional(), ...optionalFields }),
  z.strictObject({ reason: z.literal('gap'), issue: z.string().regex(/^DIFM-[A-Z0-9-]+$/u), note: z.string().trim().min(1) }),
]);
const manifest = z.strictObject({ routes: z.record(z.string(), classification) });
const readParity = (name: string) => JSON.parse(readFileSync(path.join(root, 'development/parity', name), 'utf8'));
const dialogManifest = z.strictObject({ dialogs: z.record(z.string(), classification) });
const contentTabEntries = Object.fromEntries([
  ...connectorContentTabs.map(({ id }) => `route /connectors?tab=${id}`),
  ...integrationContentTabs.map(({ id }) => `route /integrations?tab=${id}`),
].map((key) => [key, { tools: ['navigation.open', 'workspace_select_section'], note: 'Read-only content from the Add-ons tab configuration.' }]));

// Routes, IPC actions and dialog save actions are classified the same way.
const entries: Record<string, z.infer<typeof classification>> = { ...contentTabEntries, ...manifest.parse(readParity('route-tool-parity.json')).routes, ...dialogManifest.parse(readParity('dialog-actions.json')).dialogs };
const dialogs = dialogKeys(dialogSources.flatMap(files).map(source), (file) => file.fileName);
const live = new Set([...rendererRoutes(), ...ipcRoutes(), ...dialogs]);
const { commands, hidden } = commandIds();
const gapBaseline = z.record(z.string(), z.string()).parse(JSON.parse(readFileSync(path.join(root, 'development/parity/gap-baseline.json'), 'utf8')));
const aliases = new Map(Object.entries(legacyAliases));
function resolve(id: string) {
  const visited = new Set<string>();
  while (aliases.has(id) && aliases.get(id) !== id) {
    if (visited.has(id)) throw new Error(`Command alias cycle at ${id}.`);
    visited.add(id);
    id = aliases.get(id)!;
  }
  return id;
}
function validateTools(tools: string[]) {
  for (const tool of tools) {
    const id = resolve(tool);
    if (commands.has(id) && !hidden.has(id)) continue;
    console.error(`  ${hidden.has(id) ? 'UI-only' : 'Unknown'} command: ${tool}`);
    problems++;
  }
}
let problems = 0;
for (const key of [...live].sort()) {
  const entry = entries[key];
  if (!entry) {
    console.log(`${key}\tUNCLASSIFIED`);
    problems++;
  } else if ('plugin' in entry && entry.plugin && !installed(entry.plugin)) {
    console.log(`${key}\tNot mounted without ${entry.plugin}`);
  } else if ('tools' in entry) {
    const tools = [...entry.tools, ...Object.entries(entry.pluginTools ?? {}).flatMap(([plugin, ids]) => installed(plugin) ? ids : [])];
    console.log(`${key}\tChat: ${tools.join(', ')}${entry.note ? ' — ' + entry.note : ''}`);
    validateTools(tools);
  } else if (entry.reason === 'gap') {
    console.log(`${key}\tGap ${entry.issue}: ${entry.note}`);
    if (gapBaseline[key] !== entry.issue) {
      console.error(`  Gap exceeds the baseline: ${key} (${entry.issue})`);
      problems++;
    }
  } else {
    console.log(`${key}\t${entry.reason}: ${entry.note}`);
    validateTools(entry.assistedBy ?? []);
  }
}
for (const [key, entry] of Object.entries(entries)) {
  if (live.has(key) || ('plugin' in entry && entry.plugin && !installed(entry.plugin))) continue;
  console.error(`Stale classification: ${key}`);
  problems++;
}
// The playbook tells the assistant which commands to call, so it must not name UI-only ones.
for (const file of globSync('plugins/agent/difm-playbook/skills/difm-playbook/references/*.json', { cwd: root }).sort()) {
  for (const [name] of readFileSync(path.join(root, file), 'utf8').matchAll(/\b[a-z]\w*(?:\.\w+)+/gu)) {
    if (!hidden.has(name)) continue;
    console.error(`UI-only command in the assistant playbook: ${name} (${file})`);
    problems++;
  }
}
for (const problem of guidePageProblems({ routes: rendererRoutes(),
  pages: globSync('plugins/agent/difm-playbook/skills/difm-playbook/references/*.json', { cwd: root }).map((file) => path.basename(file, '.json')) })) {
  console.error(problem);
  problems++;
}
console.log(`${live.size} routes, IPC actions and dialogs, ${problems} classification errors. (${commands.size} visible command/bridge IDs, ${hidden.size} UI-only IDs inventoried.)`);
process.exitCode = problems ? 1 : 0;
