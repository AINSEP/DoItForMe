/** Static inventory only. Does not start a profile, an engine or an eval. */
import { addPdfCommandIds } from './lib/pdf-command-ids.ts';
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { DIFM_PANELS, workspacePanels, libraryRouteAliases } from '@difm/contracts';
import { todoDefinition } from '../../apps/desktop/src/main/composition/bridges/tasks-persistence.ts';
import { legacyAliases } from '../../apps/desktop/src/main/commands/aliases.ts';
import { computerToolEntries, computerCommandId } from '../../apps/desktop/src/main/computer-use/tools.ts';
import { analyzeContracts, walk } from './parity-inventory.ts';
import { loadScenarios } from '../../evals/lib/scenarios.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const app = 'apps/desktop/src/';
const files = (pattern: string) => globSync(pattern, { cwd: root }).filter((file) => !file.endsWith('.test.ts')).sort();
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const json = (file: string) => JSON.parse(read(file));
const ast = (file: string) => ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true);
const strip = (s: string) => s.replaceAll('|', '\\|').replace(/\s+/gu, ' ');
const code = (value: string) => String.fromCharCode(96) + value + String.fromCharCode(96);
const list = (values: Iterable<string>) => [...new Set(values)].sort().map(code).join(', ') || '—';
const desktop = files(app + '**/*.{ts,tsx,cts}');
const main = desktop.filter((f) => /\/main\//u.test(f));
// Feature tool schemas (memory, views) live outside the desktop app since the
// feature split, so they must be program roots for toolVisibility to find them.
const featureTools = files('features/*/src/tools/**/*.ts');
const { visible, hidden } = analyzeContracts(root, [...desktop, ...featureTools]).toolVisibility(main);
addPdfCommandIds({ visible, hidden });
const info = new Map<string, [string, string?]>();

const literal = (node?: ts.Expression) => node && ts.isStringLiteralLike(node) ? node.text : undefined;
function remember(id: string, file: string, description?: string) {
  if (!hidden.has(id)) visible.add(id);
  info.set(id, [file, description]);
}
// The old names table became legacyAliases (old spelling -> command id) in b55d6428.
for (const id of Object.values(legacyAliases)) visible.add(id);
for (const id of ['assistant_render_ui', 'tool_gaps_list']) visible.add(id);
for (const [operation, spec] of computerToolEntries) remember(computerCommandId(operation), app + 'main/computer-use/tools.ts', spec.description);
const browser = 'plugins/agent/browser-tab/protocol.mjs';
walk(ast(browser), (node) => {
  if (ts.isVariableDeclaration(node) && node.name.getText() === 'commands' && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
    for (const member of node.initializer.properties) if (member.name && ts.isStringLiteralLike(member.name)) remember(member.name.text, browser);
  }
});
for (const file of main) walk(ast(file), (node) => {
  if (!ts.isObjectLiteralExpression(node)) return;
  const fields = new Map(node.properties.flatMap((entry) => ts.isPropertyAssignment(entry) ? [[entry.name.getText(), entry.initializer] as const] : []));
  const id = literal(fields.get('id'));
  if (!id || !fields.has('description')) return;
  if (visible.has(id) || hidden.has(id)) remember(id, file, literal(fields.get('description')));
});

const types = [todoDefinition];
const pluginPages = [];
for (const file of files('plugins/agent/*/plugin.json')) {
  const manifest = json(file);
  const contrib = manifest.extensions?.difm ?? {};
  types.push(...(contrib.taskTypes ?? []));
  for (const page of contrib.ui?.pages ?? []) pluginPages.push({ ...page, pluginId: manifest.name });
  for (const [id, action] of Object.entries(contrib.actions ?? {})) remember(id, file, (action as { label: string }).label);
  if (contrib.postWrite?.tool) remember(contrib.postWrite.tool, file, contrib.postWrite.label);
}
const panels = workspacePanels(DIFM_PANELS, types.map((item) => ({ ...item, enabled: true })), {
  saved: [{ id: ':id', title: 'Saved custom page', pinned: true, pinOrder: 0 }], plugins: pluginPages,
});
type Entry = { tools?: string[]; assistedBy?: string[]; note?: string; reason?: string; issue?: string };
const { routes } = json('development/parity/route-tool-parity.json') as { routes: Record<string, Entry> };
const cases = (await loadScenarios({ dir: path.join(root, 'evals/scenarios') })).filter((c) => !c.skip);
const canonical = (id: string) => (legacyAliases as Record<string, string>)[id] ?? id;
for (const row of Object.values(routes)) for (const id of [...(row.tools ?? []), ...(row.assistedBy ?? [])].map(canonical)) {
  if (!hidden.has(id)) visible.add(id);
}
const refs = new Map<string, Set<string>>();
for (const c of cases) {
  const evidence = new Set<string>(c.toolCoverage ?? []);
  for (const check of [...c.checks, ...c.turns.flatMap((t) => [...(t.checks ?? []), ...(t.beforeApprovalChecks ?? [])])]) {
    if (typeof check.operation === 'string' && check.operation.includes('.')) evidence.add(check.operation);
    if (typeof check.query === 'string' && /\bcommand\b/u.test(check.query)) {
      for (const [, id] of check.query.matchAll(/'([a-z][\w.-]+)'/giu)) if (visible.has(canonical(id)) || hidden.has(canonical(id))) evidence.add(id);
    }
  }
  for (const id of evidence) {
    const key = canonical(id);
    if (!refs.has(key)) refs.set(key, new Set());
    refs.get(key)!.add(c.id);
  }
}
const routeRows = Object.entries(routes).filter(([key]) => key.startsWith('route /'));
const baseRoute = (key: string) => key.replace(/^route \//u, '').split(/[/?]/u)[0];
const pages = new Map(panels.map(({ id, description }) => [id, description]));
for (const [id] of libraryRouteAliases) if (!pages.has(id)) pages.set(id, 'Library route alias');
for (const [key] of routeRows) {
  const id = baseRoute(key);
  if (id && !pages.has(id)) pages.set(id, 'Additional workspace route or route family');
}
const gapRank = /purge|delete|restore|send|permission|secret|key/iu;
const gaps = Object.entries(routes).filter(([, row]) => row.reason === 'gap')
  .sort(([a], [b]) => Number(gapRank.test(b)) - Number(gapRank.test(a)) || a.localeCompare(b));
const lines = [
  '# AI tool coverage', '',
  'Generated by ' + code('node --import tsx development/scripts/generate-ai-tool-coverage.mts') + '. This is a static inventory. It does not run an engine, app, suite, journey or eval.', '',
  'Pages come from renderer panels, aliases, parity routes and bundled plugin manifests. Registry IDs come from typed registrations and computed computer, browser, legacy and plugin families. Plugin-frame commands are not chat registry commands. Externally installed packages and MCP servers are profile-dependent.', '',
  'An eval reference means scenario intent, the starting page, or an explicit check, not a passing run. A dash means no explicit reference was found, not that a prompt could never use the tool indirectly. The page mappings come from the parity manifest, with its separate IPC gaps below.', '',
  '**' + pages.size + ' page families, ' + new Set([...visible, ...hidden]).size + ' registry IDs, ' + gaps.length + ' declared parity gaps.**', '',
  '## Pages', '', '| Page | User outcome | Chat commands | Eval intent |', '| --- | --- | --- | --- |',
];
for (const [id, description] of [...pages].sort(([a], [b]) => a.localeCompare(b))) {
  const entries = routeRows.filter(([key]) => baseRoute(key) === id || (id.startsWith('tasks-') && baseRoute(key) === 'tasks-:type'));
  const tools = new Set(entries.flatMap(([, row]) => [...(row.tools ?? []), ...(row.assistedBy ?? [])]).map(canonical));
  const plugin = pluginPages.find((p) => id === 'plugin/' + p.pluginId + '/' + p.routeKey);
  if (plugin) for (const cmd of ['template.search', 'template.install', 'page.open']) tools.add(cmd);
  const covered = cases.filter((c) => id === c.route?.replace(/^#?\//u, '').split('?')[0] || c.sections?.includes(id) || c.coverage?.includes(id) ||
    c.featureCoverage?.includes(id) || (id === 'view-:id' && c.openDemo?.type === 'views')).map((c) => c.id);
  const actions = plugin ? ' Frame controls: ' + list(plugin.commands.map((p: { id: string; scope: string }) => p.id + ' (' + p.scope + ')')) + '.' : '';
  lines.push([code(id), strip(description) + actions, list(tools) + (plugin ? ' (discovery/review/navigation)' : ''), list(covered)].join(' | ').replace(/^/u, '| ') + ' |');
}
lines.push('', '## Verified gaps', '', read('development/ai-tool-gap-findings.md').trim(), '',
  '### All declared control gaps', '', '| Interface | Issue | Manifest note |', '| --- | --- | --- |');
for (const [key, row] of gaps) lines.push('| ' + code(key) + ' | ' + row.issue + ' | ' + strip(row.note ?? '') + ' |');
lines.push('', '## Registry', '', '| Command | Exposure | Registration outcome/source | Explicit eval references |', '| --- | --- | --- | --- |');
for (const id of [...new Set([...visible, ...hidden])].sort()) {
  const [source, desc] = info.get(id) ?? [];
  lines.push('| ' + [code(id), hidden.has(id) ? 'Renderer only' : 'Chat / scope-dependent',
    (desc ? strip(desc) + ' ' : '') + (source ? code(source.replace(app, '')) : ''), list(refs.get(id) ?? [])].join(' | ') + ' |');
}
const unresolved = [...refs].filter(([id]) => !visible.has(id) && !hidden.has(id));
if (unresolved.length) lines.push('', '### Scenario command references not found', '',
  ...unresolved.map(([id, matches]) => '- ' + code(id) + ' — ' + list(matches)));
writeFileSync(path.join(root, 'development/ai-tool-coverage.md'), lines.join('\n') + '\n');
