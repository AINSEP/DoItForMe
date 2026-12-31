import { existsSync } from 'node:fs';
import path from 'node:path';
import { cruise } from 'dependency-cruiser';
import { bindFindings, boundaryFindings, coreFindings, edgeFinding, packageFindings } from './guard-boundary-policy.mjs';
import { cssEdges, pluginManifestEdges, sourceEdges } from './guard-edges.mjs';
import { code, finding, readSource } from './guard-source.mjs';
import { appRoot, posix, resolver, workspaces } from './guard-workspaces.mjs';

const pluginRoot = 'plugins/agent/';
// Keep the computed expressions AND source targets visible. These are existing bundle seams,
// not a waiver for any new import in the same file.
const loaders = new Map([
  ['browser-tab/wiring.ts', [
    ["pathToFileURL(path.join(root, 'bridge.mjs')).href", ['browser-tab/bridge.mjs']],
  ]],
  ['computer-use/wiring.ts', [
    ['pathToFileURL(path.join(root, declaration.adapter)).href', ['computer-use/providers.mjs']],
  ]],
  ['fast-api-executor.ts', [
    ["pathToFileURL(join(root, 'executor.mjs')).href", ['fast-api/executor.mts']],
  ]],
  ['action-modes/runtimes.ts', [
    ['pathToFileURL(path.join(dir, id, file)).href', ['computer-use/runtime.mjs']],
  ]],
  ['desktop-agent-runtime.ts', [
    ["pathToFileURL(join(adapters, 'native-session.mjs')).href", ['antigravity/native-session.mts']],
    ["pathToFileURL(join(adapters, 'session-store.mjs')).href", ['codex/session-store.mts']],
    ["pathToFileURL(join(adapters, 'workspace-tools.mjs')).href", ['antigravity/workspace-tools.mts']],
  ]],
  ['ainsep/service.ts', [
    ["moduleUrl('companion.mjs')", ['ainsep/companion.mts']],
    ["moduleUrl('catalog.mjs')", ['ainsep/catalog.mts']],
  ]],
].flatMap(([file, entries]) => entries.map(([expression, targets]) => [
  `${appRoot}/src/main/${file}\0${expression}`, targets.map((target) => `${pluginRoot}${target}`),
])));

// Optional bundled components still contribute exact dependency edges when installed.
const optionalLoaders = new Map([
  [`${appRoot}/src/main/composition/bridges/chat-startup.ts\0pathToFileURL(entry).href`,
    ['codex', 'startup.mts', 'session-store.mts']],
  [`${appRoot}/src/main/composition/slices/calendar.ts\0pathToFileURL(entry).href`,
    ['difm-calendar', 'index.mjs']],
  [`${appRoot}/scripts/demo/profile.ts\0pathToFileURL(entry).href`,
    ['difm-calendar', 'index.mjs']],
  [`${appRoot}/src/renderer/composition/calendar-loader.ts\0import.meta.glob<CalendarPageModule>('../../../../../plugins/agent/difm-calendar/src/react/calendar-page.tsx')`,
    ['difm-calendar', 'src/react/calendar-page.tsx']],
  [`${appRoot}/src/renderer/composition/optional-plugin-locales.ts\0import.meta.glob<Readonly<Record<string, string>>>('../../../../../plugins/agent/difm-calendar/src/react/calendar-i18n.ts', { eager: true, import: 'calendarEs' })`,
    ['difm-calendar', 'src/react/calendar-i18n.ts']],
  [`${appRoot}/src/renderer/composition/optional-plugin-locales.ts\0import.meta.glob<Readonly<Record<string, string>>>('../../../../../plugins/agent/meetings/src/react/meeting-i18n.ts', { eager: true, import: 'meetingEs' })`,
    ['meetings', 'src/react/meeting-i18n.ts']],
  [`${appRoot}/src/main/composition/slices/meeting.ts\0pathToFileURL(entry).href`,
    ['meetings', 'index.mjs']],
  [`${appRoot}/src/renderer/composition/meeting.tsx\0import.meta.glob<MeetingModule>('../../../../../plugins/agent/meetings/src/react/index.ts', { eager: true })`,
    ['meetings', 'src/react/index.ts']],
  [`${appRoot}/src/renderer/composition/audio-provider.ts\0import.meta.glob<BrowserAudioProvider>('../../../../../plugins/agent/browser-speech/audio-browser.mjs', {\n  eager: true, import: 'audioProvider',\n})`,
    ['browser-speech', 'audio-browser.mjs']],
  [`${appRoot}/src/renderer/composition/audio-provider.ts\0import.meta.glob<BrowserAudioProvider>('../../../../../plugins/agent/web-speech/audio-browser.mjs', {\n  eager: true, import: 'audioProvider',\n})`,
    ['web-speech', 'audio-browser.mjs']],
]);

const bundledCatalog = pluginRoot + 'catalog.json';
const upstreamResolver = appRoot + '/src/main/plugins/bundled-catalog.ts\0`@jini-ai/agent-plugins/${id}`';

function bundledCatalogEdges(edge, resolve, root) {
  const catalog = { ...edge, kind: 'plugin-loader', specifier: bundledCatalog, to: bundledCatalog, unresolved: !existsSync(path.join(root, bundledCatalog)) };
  if (catalog.unresolved) return [catalog];
  const entries = JSON.parse(readSource(root, bundledCatalog));
  return [catalog, ...Object.entries(entries).flatMap(([id, entry]) => {
    if (entry.source === 'local') return [];
    const specifier = '@jini-ai/agent-plugins/' + id;
    return [{ ...edge, specifier, ...resolve(edge.from, specifier) }];
  })];
}

// Servers the desktop builds around Jini modules: the manifest names the bundled file, the source is the desktop's.
const hostServers = new Map([
  [`${pluginRoot}web-search/mcp.json\0./server.mjs`, `${appRoot}/src/plugin-hosts/web-search.mjs`],
]);

function expandEdge(edge, resolve, knownFiles, root) {
  const host = hostServers.get(`${edge.from}\0${edge.specifier}`);
  if (host) return [{ ...edge, kind: 'plugin-loader', to: host, unresolved: !knownFiles.has(host) }];
  if (edge.specifier !== null) return [{ ...edge, ...resolve(edge.from, edge.specifier) }];
  if (edge.kind === 'resolution' && `${edge.from}\0${edge.expression}` === upstreamResolver) return bundledCatalogEdges(edge, resolve, root);
  const optional = optionalLoaders.get(`${edge.from}\0${edge.expression}`);
  if (optional) {
    const folder = pluginRoot + optional[0];
    if (!knownFiles.has(folder + '/' + (optional[2] ?? 'plugin.json'))) return [];
    const to = folder + '/' + optional[1];
    return [{ ...edge, kind: 'plugin-loader', specifier: edge.expression, to, unresolved: !knownFiles.has(to) }];
  }
  const targets = edge.kind === 'dynamic' && loaders.get(`${edge.from}\0${edge.expression}`);
  if (!targets) return [{ ...edge, specifier: edge.expression ?? '<no argument>', computed: true }];
  return targets.map((to) => ({ ...edge, kind: 'plugin-loader', specifier: edge.expression, to, unresolved: !knownFiles.has(to) }));
}

async function cruiseEdges(root, files, resolve, partial) {
  if (!files.length) return { edges: [], cycles: 0, modules: 0 };
  const cfg = path.join(root, appRoot, 'tsconfig.renderer.json');
  const graph = await cruise(files, {
    baseDir: root,
    ...(partial ? { maxDepth: 1 } : {}),
    outputType: 'json',
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['@difm/source', 'import', 'require', 'default'],
      extensionAlias: { '.js': ['.ts', '.tsx', '.js'], '.mjs': ['.mts', '.mjs'], '.cjs': ['.cts', '.cjs'] },
    },
    doNotFollow: { path: '(^|/)(node_modules|dist|vendor|generated)/' },
    ...(existsSync(cfg) ? { tsConfig: { fileName: cfg } } : {}),
    validate: true,
    ruleSet: { forbidden: [{ name: 'no-circular', severity: 'error', from: {}, to: { circular: true } }] },
  });
  const output = typeof graph.output === 'string' ? JSON.parse(graph.output) : graph.output;
  if (!Array.isArray(output?.modules) || (files.length > 0 && !output.modules.length)) {
    throw new Error('Dependency-cruiser did not return the requested module graph.');
  }
  const repoPath = (file) => posix(path.isAbsolute(file) ? path.relative(root, file) : file);
  const input = new Set(files);
  const edges = output.modules.filter(({ source }) => input.has(repoPath(source))).flatMap(({ source, dependencies }) => dependencies.flatMap((dep) => {
    const from = repoPath(source);
    const to = dep.resolved && repoPath(dep.resolved);
    if (!dep.module || !to || dep.couldNotResolve || /(^|\/)(?:node_modules|dist)\//u.test(to)) return [];
    const originalResolution = resolve(from, dep.module);
    const kind = dep.dependencyTypes?.includes('type-only') ? 'type' : 'module';
    return [{ from, specifier: dep.module, kind, ...originalResolution, to: originalResolution.to ?? to }];
  }));
  return { edges, cycles: output.summary?.violations?.filter(({ rule }) => rule.name === 'no-circular').length ?? 0,
    modules: output.modules.length };
}

// Tarjan SCCs. Each normalized directed edge inside a component is itself on a cycle.
// Unlike SCC counts, this catches a new edge in an existing cycle and allows a cycle to shrink.
export function cyclicEdges(edges) {
  const graph = new Map();
  for (const edge of edges) {
    if (!graph.has(edge.from)) graph.set(edge.from, []);
    graph.get(edge.from).push(edge.to);
  }
  const indexes = new Map();
  const low = new Map();
  const active = new Set();
  const stack = [];
  const components = new Map();
  let next = 0;
  function visit(node) {
    indexes.set(node, next);
    low.set(node, next++);
    active.add(node);
    stack.push(node);
    for (const to of graph.get(node) ?? []) {
      if (!indexes.has(to)) {
        visit(to);
        low.set(node, Math.min(low.get(node), low.get(to)));
      } else if (active.has(to)) {
        low.set(node, Math.min(low.get(node), indexes.get(to)));
      }
    }
    if (low.get(node) !== indexes.get(node)) return;
    let member;
    do {
      member = stack.pop();
      active.delete(member);
      components.set(member, node);
    } while (member !== node);
  }
  for (const node of graph.keys()) if (!indexes.has(node)) visit(node);
  return edges.filter(({ from, to }) => components.get(from) === components.get(to));
}

export function cycleFindings(edges) {
  const unique = new Map();
  for (const { from, to, kind } of edges) {
    const key = JSON.stringify([from, to, kind === 'type']);
    unique.set(key, { from, to, kind });
  }
  const all = [...unique.values()];
  const runtime = cyclicEdges(all.filter(({ kind }) => kind !== 'type'));
  const runtimePairs = new Set(runtime.map(({ from, to }) => JSON.stringify([from, to])));
  const typed = cyclicEdges(all).filter(({ from, to, kind }) => kind === 'type' || !runtimePairs.has(JSON.stringify([from, to])));
  const toRow = (rule) => ({ from, to }) => finding(`boundary/${rule}`, from, 'directed-edge', { related: [to], message: `${from} → ${to}` });
  const typedPairs = [...new Map(typed.map(({ from, to }) => [JSON.stringify([from, to]), { from, to }])).values()];
  return [...runtime.map(toRow('runtime-cycle')), ...typedPairs.map(toRow('type-cycle'))];
}

export async function scanBoundaries(root, files, inventory = files) {
  const packages = workspaces(root);
  const resolve = resolver(root, packages);
  const sources = files.filter((file) => code.test(file) || file.endsWith('.css'));
  // A changed importer can still resolve an unchanged package entry or optional plugin.
  const known = new Set(inventory);
  const read = (file) => readSource(root, file);
  const scanned = sources.flatMap((file) => file.endsWith('.css') ? cssEdges(file, read(file)) : sourceEdges(file, read(file)));
  const astEdges = [...scanned, ...pluginManifestEdges(root, files)].flatMap((edge) => expandEdge(edge, resolve, known, root));
  const depGraph = await cruiseEdges(root, sources.filter((file) => code.test(file)), resolve, inventory !== files);
  const spellings = new Map(astEdges.map((edge) => [JSON.stringify([edge.from, edge.specifier]), edge]));
  const cruiseResolved = new Map(depGraph.edges.filter(({ to }) => known.has(to)).map((edge) => [JSON.stringify([edge.from, edge.specifier]), edge]));
  const supplemental = depGraph.edges.filter((edge) => known.has(edge.from) && known.has(edge.to) &&
    !spellings.has(JSON.stringify([edge.from, edge.specifier])));
  const edges = [...astEdges.map((edge) => {
    if (!edge.unresolved || edge.workspace) return edge;
    const alternative = cruiseResolved.get(JSON.stringify([edge.from, edge.specifier]));
    return alternative ? { ...edge, unresolved: false, to: alternative.to } : edge;
  }), ...supplemental];
  const findings = [
    ...packageFindings({ workspaces: packages, root, files: inventory }),
    ...coreFindings({ workspaces: packages, files, read }),
    ...(inventory === files || files.some((file) => file.startsWith(appRoot + '/src/main/composition/'))
      ? bindFindings({ workspaces: packages, files: inventory, read }) : []),
  ];
  for (const edge of edges) {
    findings.push(...boundaryFindings(edge, packages));
    if (edge.computed) findings.push(edgeFinding('unmodeled-loader', edge));
    if (edge.unresolved) findings.push(edgeFinding('unresolved-import', edge));
  }
  const local = edges.filter(({ from, to }) => known.has(from) && known.has(to));
  findings.push(...cycleFindings(local.filter(({ kind }) => kind !== 'resolution')));
  const pluginEdges = edges.filter(({ kind }) => kind === 'plugin-loader' || kind === 'plugin').length;
  const featurePackages = packages.filter(({ kind }) => kind === 'feature').length;
  return { findings, stats: { files: sources.length, edges: edges.length, localEdges: local.length, pluginEdges, featurePackages,
    cruisedModules: depGraph.modules, cruiserCircularEdges: depGraph.cycles } };
}
