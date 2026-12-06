import { officeCommand, type OfficeReply } from './office.ts';
import { z } from 'zod';
import { embeddedCommand, type EditorDownload, type EditorSnapshot } from './embedded-editors.ts';
import { pluginPageRuntimeRequest, type EffectReceipt, type FrameCommandResult, type PluginPageMount } from './plugin-pages.ts';
import { importChoices, type ImportReview, type PageBundle } from './page-transfer.ts';
import { recordMutation } from './records.ts';
import { componentName, componentSlots, jsonRecord, viewAction, viewContainers, viewKey, viewLabel } from './view-catalog.ts';
import { inspectViewInput, workspaceTimeZone, type ViewInspection } from '../features/page-check/contracts/index.ts';

import { catalogSearch, contributionId, templateSelection, uiVersion, type CatalogMatch,
  type PluginPageEntry, type TemplateReview, type WidgetEntry, type WidgetMount } from './plugin-ui.ts';

export const editableViewComponentId = 'difm.editable-view';
const args = jsonRecord.optional();
export const viewSource = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('literal'), value: z.json() }),
  z.strictObject({ kind: z.literal('query'), command: z.enum(['view.params', 'tasks.list', 'calendar.today', 'record.query']), args }),
  z.strictObject({ kind: z.literal('connector'), target: z.enum(['plugin', 'external']),
    id: z.string().min(1).max(128), tool: z.string().min(1).max(128), args }),
]);
const refreshPolicy = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('manual') }),
  z.strictObject({ mode: z.literal('onOpen') }),
  z.strictObject({ mode: z.literal('interval'), seconds: z.number().int().min(30).max(86_400) }),
]);
export const viewBinding = z.strictObject({
  node: viewKey, slot: viewKey, source: viewSource, refresh: refreshPolicy,
  select: z.array(z.union([z.string().min(1).max(120), z.number().int().nonnegative()])).max(12).optional(),
});
export const viewNode = z.strictObject({
  id: viewKey, component: componentName, label: viewLabel.optional(), props: jsonRecord,
  children: z.array(viewKey).max(60).optional(),
});
export const viewSpec = z.strictObject({ title: viewLabel, root: viewKey, nodes: z.array(viewNode).min(1).max(60) });
export const viewDraft = z.strictObject({ spec: viewSpec, bindings: z.array(viewBinding).max(120), params: jsonRecord });
const pageSource = z.union([z.literal('ai-composed'), z.templateLiteral(['template:', contributionId, '@', uiVersion]),
  z.templateLiteral(['plugin-page:', contributionId])]);
const provenance = z.strictObject({
  contribution: contributionId, publisher: z.string(), version: uiVersion, digest: z.hash('sha256'),
  base: viewDraft, collections: z.record(z.string(), z.uuid()),
});
const pageMetadata = {
  source: pageSource, template: provenance.optional(), trashed: z.boolean(),
  pinOrder: z.number().int().nonnegative(), publishedRevision: z.number().int().positive().nullable(),
};
export const persistedView = viewDraft.extend({ id: z.uuid(), revision: z.number().int().positive(), saved: z.boolean(),
  pinned: z.boolean(), canUndo: z.boolean(), ...pageMetadata });
export const pageMetadataSchema = z.object(pageMetadata);
export const pageList = z.strictObject({ trashed: z.boolean().optional() });
export const templateInstall = z.strictObject({ token: z.uuid() });
export const widgetTarget = z.strictObject({ node: viewKey, context: z.enum(['chat', 'page']) });
export const viewPatch = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('title'), value: viewLabel }),
  z.strictObject({ op: z.literal('root'), value: viewKey }),
  z.strictObject({ op: z.literal('putNode'), node: viewNode }),
  z.strictObject({ op: z.literal('removeNode'), id: viewKey }),
  z.strictObject({ op: z.literal('putBinding'), binding: viewBinding }),
  z.strictObject({ op: z.literal('removeBinding'), node: viewKey, slot: viewKey }),
  z.strictObject({ op: z.literal('setParam'), name: viewKey, value: z.json() }),
  z.strictObject({ op: z.literal('removeParam'), name: viewKey }),
]);
export const viewTarget = z.strictObject({ id: z.uuid(), revision: z.number().int().positive() });
export const templateUpgrade = viewTarget.extend({ apply: z.boolean(), keepEdits: z.boolean().optional(), digest: z.hash('sha256').optional() });
export const viewPin = viewTarget.extend({ pinned: z.boolean() });
export const viewUpdate = viewTarget.extend({ patches: z.array(viewPatch).min(1).max(120) });
export const viewRequest = z.discriminatedUnion('type', [
  ...pluginPageRuntimeRequest,
  ...embeddedCommand.options,
  z.strictObject({ type: z.literal('office'), command: officeCommand }),
  pageList.extend({ type: z.literal('list') }),
  catalogSearch.extend({ type: z.literal('templateSearch') }),
  catalogSearch.extend({ type: z.literal('widgetSearch') }),
  z.strictObject({ type: z.literal('pluginPages') }),
  templateSelection.extend({ type: z.literal('templateReview') }),
  templateInstall.extend({ type: z.literal('templateInstall') }),
  templateUpgrade.extend({ type: z.literal('templateUpgrade') }),
  viewTarget.extend(widgetTarget.shape).extend({ type: z.literal('widgetMount') }),
  viewTarget.extend(widgetTarget.shape).extend({ type: z.literal('widgetEvent'), token: z.uuid(), event: viewKey, payload: z.json() }),
  z.strictObject({ type: z.literal('widgetRelease'), token: z.uuid() }),
  viewTarget.extend({ type: z.literal('pageExport') }),
  z.strictObject({ type: z.literal('pageImportReview'), source: z.string().max(500_000) }),
  z.strictObject({ type: z.literal('pageImport'), token: z.uuid(), choices: importChoices }),
  viewTarget.extend({ type: z.literal('rename'), title: viewLabel }),
  viewTarget.extend({ type: z.literal('reorder'), direction: z.enum(['up', 'down']) }),
  viewTarget.extend({ type: z.literal('undoReorder') }),
  viewTarget.extend({ type: z.literal('duplicate') }),
  viewTarget.extend({ type: z.literal('trash'), trashed: z.boolean() }),
  z.strictObject({ type: z.literal('get'), id: z.uuid(), includeTrash: z.boolean().optional() }),
  z.strictObject({ type: z.literal('create'), draft: viewDraft }),
  viewUpdate.extend({ type: z.literal('patch') }),
  viewTarget.extend({ type: z.literal('edit'), draft: viewDraft }),
  viewTarget.extend({ type: z.literal('save') }),
  viewPin.extend({ type: z.literal('pin') }),
  viewTarget.extend({ type: z.literal('undo') }),
  viewTarget.extend({ type: z.literal('delete') }),
  inspectViewInput.extend({ type: z.literal('inspect') }),
  viewTarget.extend({ type: z.literal('resolve'), node: viewKey, slot: viewKey, timeZone: workspaceTimeZone.optional() }),
  viewTarget.extend({ type: z.literal('recordWrite'), node: viewKey, mutation: recordMutation }),
  viewTarget.extend({ type: z.literal('action'), node: viewKey, slot: z.enum(['action', 'onChange']), values: jsonRecord.optional() }),
  viewTarget.extend({ type: z.literal('writeSlot'), node: viewKey, slot: z.enum(['rows', 'items']), value: z.json() }),
]);
export const viewChannels = { request: 'difm:views:request', changed: 'difm:views:changed' } as const;

export type ViewDraft = z.infer<typeof viewDraft>;
export type ViewNode = z.infer<typeof viewNode>;
export type ViewBinding = z.infer<typeof viewBinding>;
export type ViewPatch = z.infer<typeof viewPatch>;
export type PersistedView = z.infer<typeof persistedView>;
export type ViewTarget = z.infer<typeof viewTarget>;
export type ViewRequest = z.infer<typeof viewRequest>;
export type ViewAction = z.infer<typeof viewAction>;
export type ViewJson = z.infer<ReturnType<typeof z.json>>;
export type PageMetadata = z.infer<typeof pageMetadataSchema>;
export type ViewSummary = Pick<PersistedView, 'id' | 'pinned' | 'revision' | 'source' | 'pinOrder' | 'trashed'> & { title: string };
export type TemplateUpgrade = { version: string; digest?: string; conflicts: string[]; draft?: ViewDraft; applied?: PersistedView };
export type ViewReply<R extends ViewRequest> =
  R extends { type: 'office'; command: infer C extends import('./office.ts').OfficeCommand } ? OfficeReply<C> :
  R extends { type: 'editorOpen' | 'editorPatch' } ? EditorSnapshot :
  R extends { type: 'editorExport' } ? EditorDownload :
  R extends { type: 'editorSelection' } ? { complete: true } :
  R extends { type: 'effectDecision' } ? EffectReceipt :
  R extends { type: 'pluginPageAccess' | 'pluginPageRelease' } ? { complete: true } :
  R extends { type: 'pluginPageMount' } ? PluginPageMount :
  R extends { type: 'pluginPageCommand' } ? FrameCommandResult :
  R extends { type: 'pageImportReview' } ? ImportReview :
  R extends { type: 'pageExport' } ? PageBundle :
  R extends { type: 'list' } ? ViewSummary[] :
  R extends { type: 'templateSearch' } ? CatalogMatch[] :
  R extends { type: 'widgetSearch' } ? WidgetEntry[] :
  R extends { type: 'pluginPages' } ? PluginPageEntry[] :
  R extends { type: 'templateReview' } ? TemplateReview :
  R extends { type: 'templateUpgrade' } ? TemplateUpgrade :
  R extends { type: 'widgetMount' } ? WidgetMount :
  R extends { type: 'widgetEvent' | 'widgetRelease' } ? { complete: true } :
  R extends { type: 'resolve' } ? { value: ViewJson } :
  R extends { type: 'inspect' } ? ViewInspection :
  R extends { type: 'delete' } ? null :
  R extends { type: 'action' } ? { complete: true } | { approval: EffectReceipt } :
  R extends { type: 'recordWrite' } ? { complete: true } : PersistedView;

export interface ViewsBridge {
  request: <R extends ViewRequest>(input: R) => Promise<ViewReply<R>>;
  onChanged: (input: { listener: () => void }) => () => void;
}

export const lookupBinding = (bindings: ViewBinding[], node: string, slot: string) =>
  bindings.find((binding) => binding.node === node && binding.slot === slot);

function validateTree({ root, nodes }: ViewDraft['spec']) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const visited = new Set<string>();
  const visit = (id: string, depth: number) => {
    const node = byId.get(id);
    if (!node || visited.has(id) || depth > 12) throw new Error('Use unique nodes in a connected tree up to 12 levels deep.');
    if (node.children?.length && !viewContainers.has(node.component)) throw new Error(`${node.component} cannot contain children.`);
    visited.add(id);
    node.children?.forEach((child) => visit(child, depth + 1));
  };
  visit(root, 1);
  if (visited.size !== nodes.length) throw new Error('Every view node needs a unique ID and a place in the layout.');
}

function validateSlots({ nodes, bindings }: { nodes: ViewNode[]; bindings: ViewBinding[] }) {
  for (const { id, component, props } of nodes) {
    const slots = componentSlots(component);
    checkKnownSlots(component, props, slots);
    const nodeBindings = component === 'Widget' ? [] : bindings;
    for (const [slot, schema] of Object.entries(slots)) {
      const binding = lookupBinding(nodeBindings, id, slot);
      const value = binding?.source.kind === 'literal' ? binding.source.value : props[slot];
      if (binding && binding.source.kind !== 'literal' && !Object.hasOwn(props, slot)) continue;
      if (!schema.safeParse(value).success) throw new Error(`Invalid value for ${id}.${slot}.`);
    }
  }
}

function checkKnownSlots(component: ViewNode['component'], props: ViewNode['props'], slots: ReturnType<typeof componentSlots>) {
  const unknown = Object.keys(props).find((slot) => !Object.hasOwn(slots, slot));
  if (unknown !== undefined) throw new Error(`${component} has no ${unknown} slot.`);
}

function isBindableSlot(component: ViewNode['component'], slot: string) {
  if (slot === 'reference' && (component === 'Spreadsheet' || component === 'Document')) return false;
  return component === 'Widget' || Object.hasOwn(componentSlots(component), slot);
}

function validateBindings({ spec, bindings }: ViewDraft) {
  const seen = new Set<string>();
  const nodes = new Map(spec.nodes.map(({ id, component }) => [id, component]));
  for (const { node, slot } of bindings) {
    const component = nodes.get(node);
    const key = `${node}.${slot}`;
    if (!component || seen.has(key) || !isBindableSlot(component, slot)) throw new Error(`Invalid or duplicate binding for ${key}.`);
    if (slot === 'action' || slot === 'onChange' || (component === 'Collection' && slot === 'collection')) throw new Error('Configure actions in the component properties.');
    seen.add(key);
  }
}

export function checkViewDraft(input: unknown): ViewDraft {
  const draft = viewDraft.parse(input);
  if (JSON.stringify(draft).length > 240_000) throw new Error('The view exceeds its storage limit.');
  validateTree(draft.spec);
  validateBindings(draft);
  validateSlots({ nodes: draft.spec.nodes, bindings: draft.bindings });
  return draft;
}

export function draftOf({ spec, bindings, params }: ViewDraft): ViewDraft {
  return { spec, bindings, params };
}
