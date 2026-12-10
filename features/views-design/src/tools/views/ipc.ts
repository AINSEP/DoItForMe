import { CommandRefusal } from '@difm/commands';
import type { embeddedCommand } from '@difm/contracts';
import { z } from 'zod';
import { recordValues } from '@difm/contracts';
import { openExternalSafe } from '@difm/contracts';
import type { bindPageBundles } from '../../adapters/views/page-bundles.ts';
import type { ViewRecords } from '../../core/ports.ts';
import { publicViewLink, viewAction } from '@difm/contracts';
import { viewRequest, type ViewRequest } from '@difm/contracts';
import type { PluginRuntimeRequest } from '@difm/contracts';
import { simulation, type bindPageEffects } from '../../adapters/views/effects.ts';
import type { bindPluginPageRuntime } from '../../adapters/views/plugin-page-runtime.ts';
import { defineCommand, jsonOutput, type Caller, type CommandRegistry } from '@difm/commands';
import { viewKey } from '@difm/contracts';
import { draftOf } from '@difm/contracts';
import { viewArguments } from '@difm/contracts';
import { registerPluginPageAccess } from './plugin-page-access.ts';
import { setViewParams } from '../../core/views/params.ts';
import { registerSavedViewCommands, savedViewCommandIds } from './commands.ts';
import type { bindViewResolution } from '../../adapters/views/resolve.ts';
import type { ContributionCatalog } from '../../adapters/views/contribution-catalog.ts';
import type { TemplateService } from '../../adapters/views/templates.ts';
import type { bindWidgets } from '../../adapters/views/widgets.ts';
import { updateLiteralSlot, type ViewStore } from '../../adapters/views/store.ts';

const command = defineCommand<Caller>();

const nativeOutput = { output: z.unknown(), outputSchema: {}, uiOnly: true } as const;
const viewCommandName = (type: ViewRequest['type']) => 'view.' + (type === 'get' ? 'readLocal' : type);

const completed = { complete: true } as const;
type RecordWrite = Extract<ViewRequest, { type: 'recordWrite' }>;

function writeRecord({ store, records }: Ports, input: RecordWrite) {
  const { view } = store.current(input);
  const node = view.spec.nodes.find(({ id }) => id === input.node);
  if (node?.component !== 'Collection') throw new CommandRefusal('INPUT', 'This component cannot edit a collection.');
  records.write(z.uuid().parse(node.props['collection']), input.mutation);
  return completed;
}

type EmbeddedRequest = z.infer<typeof embeddedCommand>;
type SavedViewCommand = keyof typeof savedViewCommandIds;
type PageRequest = Exclude<ViewRequest, PluginRuntimeRequest | EmbeddedRequest | { type: 'office' }>;
type NativeRequest = Exclude<ViewRequest, { type: 'delete' | 'editorExport' | SavedViewCommand }>;

function isEditorRequest(input: ViewRequest): input is EmbeddedRequest {
  return input.type.startsWith('editor');
}
type Action = Extract<ViewRequest, { type: 'action' }>;
type Ports = { user: () => Caller; editors: { request(input: EmbeddedRequest): Promise<unknown> }; pages: ReturnType<typeof bindPluginPageRuntime>; effects: ReturnType<typeof bindPageEffects>; bundles: ReturnType<typeof bindPageBundles>; records: ViewRecords; store: ViewStore; catalog: ContributionCatalog; templates: TemplateService; widgets: ReturnType<typeof bindWidgets>; resolve: ReturnType<typeof bindViewResolution>; openExternal: (href: string) => Promise<unknown> };

async function runViewAction({ store, openExternal, records, effects }: Ports, input: Action) {
  const { view } = store.current(input);
  const node = view.spec.nodes.find(({ id }) => id === input.node);
  const action = viewAction.parse(node?.props[input.slot]);
  const args = viewArguments(action.args, view.params, input.values);
  if (action.command === simulation) {
    const { id, revision, node, slot } = input;
    return { approval: effects.prepare({ kind: 'view', id, revision, node, slot }, args) };
  }
  if (action.command === 'link.open') {
    const { url } = z.strictObject({ url: publicViewLink }).parse(args);
    await openExternalSafe(url, openExternal);
  } else if (action.command === 'record.create') {
    const { collection, ...values } = args;
    records.write(z.uuid().parse(collection), { operation: 'create', values: recordValues.parse(Object.fromEntries(Object.entries(values).filter(([, value]) => value !== ''))) });
  } else setViewParams(store, view, args);
  return completed;
}

function handleView(ports: Ports, input: Extract<NativeRequest, PageRequest>) {
  const { store } = ports;
  switch (input.type) {
    case 'get': return store.get(input).view;
    case 'create': return store.create({ draft: input.draft, saved: true });
    case 'patch': return store.patch(input, input.patches);
    case 'edit': return store.edit(input, input.draft);
    case 'save': return store.mark(input);
    default: return managePage(ports, input);
  }
}

function managePage(ports: Ports, input: Exclude<Parameters<typeof handleView>[1], { type: 'get' | 'create' | 'edit' | 'patch' | 'save' }>) {
  const { store } = ports;
  switch (input.type) {
    case 'rename': return store.patch(input, [{ op: 'title', value: input.title }]);
    case 'undoReorder': return store.undoReorder(input);
    case 'pageExport': return ports.bundles.export(input);
    case 'pageImportReview': return ports.bundles.review(input.source);
    case 'pageImport': return ports.bundles.apply(input.token, input.choices);
    case 'duplicate': return store.duplicate(input);
    case 'trash': return store.trash(input, input.trashed, ports.user());
    case 'reorder': return store.reorder(input, input.direction);
    default: return useContribution(ports, input);
  }
}

function useContribution(ports: Ports, input: Exclude<Parameters<typeof managePage>[1], { type: 'rename' | 'duplicate' | 'trash' | 'reorder' | 'undoReorder' | 'pageExport' | 'pageImportReview' | 'pageImport' }>) {
  const { catalog, templates } = ports;
  switch (input.type) {
    case 'templateSearch': return catalog.search(input);
    case 'widgetSearch': return catalog.widgets(input);
    case 'pluginPages': return catalog.panels();
    case 'templateReview': return templates.review(input.contribution);
    case 'templateInstall': return templates.install(input.token);
    default: return interactWithView(ports, input);
  }
}

function interactWithView(ports: Ports, input: Extract<ViewRequest, { type: 'resolve' | 'action' | 'recordWrite' | 'writeSlot' | 'widgetMount' | 'widgetEvent' | 'widgetRelease' }>) {
  const { store, resolve, widgets } = ports;
  switch (input.type) {
    case 'widgetMount': return widgets.mount(input);
    case 'widgetEvent': return widgets.event(input);
    case 'widgetRelease': return widgets.release(input.token);
    case 'resolve': return resolve(input);
    case 'recordWrite': return writeRecord(ports, input);
    case 'action': return runViewAction(ports, input);
    case 'writeSlot': return store.edit(input, updateLiteralSlot({ view: store.current(input).view,
      nodeId: input.node, slot: input.slot, value: input.value }));
  }
}

function isRuntimeRequest(input: ViewRequest): input is PluginRuntimeRequest {
  switch (input.type) {
    case 'pluginPageAccess':
    case 'pluginPageMount':
    case 'pluginPageCommand':
    case 'pluginPageRelease':
    case 'effectDecision': return true;
    default: return false;
  }
}

async function dispatchView(ports: Ports, input: Exclude<NativeRequest, { type: 'office' }>) {
  await ports.catalog.ready;
  if (isEditorRequest(input)) return ports.editors.request(input);
  return isRuntimeRequest(input) ? ports.pages.request(input) : handleView(ports, input);
}

function nativeViewRequest(input: ViewRequest): input is NativeRequest {
  return input.type !== 'delete' && input.type !== 'editorExport' && !Object.hasOwn(savedViewCommandIds, input.type);
}

export function registerViewCommands({ registry, ...ports }: Ports & { registry: CommandRegistry<Caller> }) {
  registerSavedViewCommands({ registry, ...ports });
  registerPluginPageAccess(registry, ports.pages);
  for (const input of viewRequest.options) {
    const type = input.shape.type.value;
    if (type === 'office' || type === 'pluginPageAccess' || type === 'delete' || type === 'editorExport' || Object.hasOwn(savedViewCommandIds, type)) continue;
    registry.register(command({ ...nativeOutput, id: viewCommandName(type), input, description: 'View workspace action: ' + type,
      risk: ['get', 'resolve', 'pluginPages'].includes(type) ? 'read' : 'local-reversible',
      apply: (request) => { if (nativeViewRequest(request) && request.type !== 'office') return dispatchView(ports, request); } }));
  }
  const remove = z.strictObject({ id: z.uuid(), revision: z.number().int().positive() });
  registry.register(command({ output: jsonOutput, id: 'view.delete', description: 'Move a saved view or pinned custom page to Trash.',
    input: remove, risk: 'local-reversible',
    apply: (input, caller) => { ports.store.trash(input, true, caller); } }));
}

export function invokeViewRequest(request: ViewRequest, invoke: (id: string, input: unknown) => Promise<unknown>) {
  if (request.type === 'pluginPageAccess') {
    const { type: _, ...input } = request;
    return invoke('page.pluginAccess', input);
  }
  if (request.type === 'editorPatch' && request.patch.op === 'doc.edit') {
    const { id, node, revision, patch: { html, review } } = request;
    return invoke('doc.save', { local: { id, node, revision, html, review } });
  }
  if (request.type === 'editorExport' && (request.format === 'pdf' || request.format === 'docx')) {
    const { id, node, revision, format } = request;
    return invoke('doc.export', { local: { id, node, revision, format } });
  }
  if (request.type === 'editorExport') {
    const { type: _type, ...input } = request;
    return invoke('office.export', input);
  }
  if (request.type === 'delete') return invoke('view.delete', { id: request.id, revision: request.revision });
  if (!nativeViewRequest(request)) {
    const { type, ...input } = request;
    return invoke(savedViewCommandIds[type], input);
  }
  return invoke(viewCommandName(request.type), request);
}
