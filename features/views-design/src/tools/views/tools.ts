import { pageTarget, parsePageTarget } from '@difm/contracts';
import { defineCommand, recordedInverse, withCommandUndo, jsonOutput } from '@difm/commands';
import { chatRun, type ChatRunCaller } from '@difm/contracts';
import { validatedA2uiMessage } from '@jini-ai/agentic/render-surface';
import { ToolInputError, type SurfaceEmitter } from '@jini-ai/core';
import { A2UI_DISPLAY_ONLY_PROPERTY, createLabCatalog, parseAgentToRendererMessage } from '@jini-ai/protocol/a2ui';
import { z } from 'zod';
import { viewRevisionPath } from '@difm/contracts';
import { collectionQuery, recordMutation } from '@difm/contracts';
import { viewCatalog, viewContainers } from '@difm/contracts';
import { catalogSearch, templateSelection } from '@difm/contracts';
import { checkViewDraft, editableViewComponentId, lookupBinding, viewDraft, viewUpdate, type ViewSummary, type PersistedView, type ViewDraft } from '@difm/contracts';
import { viewTaskQuery } from '@difm/contracts';
import type { ContributionCatalog } from '../../adapters/views/contribution-catalog.ts';
import type { TemplateService } from '../../adapters/views/templates.ts';
import { describeError, viewFailureCopy } from '../../core/errors.ts';
import type { ViewFailure, ViewRecords } from '../../core/ports.ts';
import { activeWidget } from '../../adapters/views/contribution-catalog.ts';
import { type ViewStore } from '../../adapters/views/store.ts';

const command = defineCommand<ChatRunCaller>();

type Ports = { report?: ViewFailure; openPage?: (route: string, runId: string) => unknown; records: ViewRecords; store: ViewStore; catalog: ContributionCatalog; templates: TemplateService; chatForRun: (runId: string) => string | undefined;
  activeViewForRun: (runId: string) => string | undefined; allowedImage: (runId: string, reference: string) => boolean; allowedSource?: (runId: string, reference: string) => boolean };
const catalogId = createLabCatalog({}).catalogId;

function viewCommand<S extends z.ZodType>({ id, description, input, risk, inverse, example, run }: {
  id: string; description: string; input: S; risk: 'read' | 'local-reversible'; inverse?: typeof recordedInverse;
  example?: z.input<S>;
  run: (input: z.output<S>, runId: string, emit?: SurfaceEmitter) => unknown;
}) {
  const inputSchema = { ...z.toJSONSchema(input, { target: 'draft-7', io: 'input' }), ...(example === undefined ? {} : { examples: [example] }) };
  return command({ id, description, input, inputSchema, risk, inverse, example, output: jsonOutput,
    // The old MCP projection did not forward capability metadata for these view tools.
    apply: async (data, caller) => {
      const { runId, options } = chatRun(caller);
      try { return await run(data, runId, options?.emitSurface); }
      catch (error) { throw new ToolInputError({ message: describeError(error, viewFailureCopy.chatOperation) }); }
    },
  });
}

function imageInput(draft: ViewDraft, node: ViewDraft['spec']['nodes'][number]) {
  return { binding: lookupBinding(draft.bindings, node.id, 'reference'), fallback: node.props['reference'] };
}

function assertAgentImage(ports: Ports, input: ReturnType<typeof imageInput>, runId: string) {
  const source = input.binding?.source;
  const reference = source?.kind === 'literal' ? source.value : input.fallback;
  if ((source && source.kind !== 'literal') || typeof reference !== 'string' || !ports.allowedImage(runId, reference)) {
    throw new Error('Use an approved Library image reference from this chat.');
  }
}

function checkAgentSources(ports: Ports, draft: ViewDraft, runId: string, previous?: ViewDraft) {
  for (const node of draft.spec.nodes) {
    if (node.component === 'Spreadsheet' || node.component === 'Document') {
      checkEditorSource(ports, node, runId, previous);
      continue;
    }
    if (node.component !== 'Image') continue;
    const input = imageInput(draft, node);
    const existing = previous?.spec.nodes.find(({ id, component }) => id === node.id && component === 'Image');
    if (previous && existing && JSON.stringify(imageInput(previous, existing)) === JSON.stringify(input)) continue;
    assertAgentImage(ports, input, runId);
  }
}

function checkEditorSource(ports: Ports, node: ViewDraft['spec']['nodes'][number], runId: string, previous?: ViewDraft) {
  const reference = node.props['reference'];
  if (typeof reference !== 'string' || (reference.startsWith('NOTE:') || reference.startsWith('OFFICE:'))) return;
  const existing = previous?.spec.nodes.find(({ id, component }) => id === node.id && component === node.component);
  if (existing?.props['reference'] === reference) return;
  if (!ports.allowedSource?.(runId, reference)) throw new Error('Use a shared Library file or a document attached to the current chat.');
}

async function emitPlacement(emit: SurfaceEmitter, { id, spec }: PersistedView, preview = false) {
  const surfaceId = crypto.randomUUID();
  const messages = [
    { createSurface: { surfaceId, catalogId, surfaceProperties: { [A2UI_DISPLAY_ONLY_PROPERTY]: true } } },
    { updateComponents: { surfaceId, components: [{ id: 'root', component: editableViewComponentId, viewId: id, title: spec.title, ...(preview ? { preview } : {}) }] } },
  ];
  for (const raw of messages) {
    const message = validatedA2uiMessage({ message: { version: 'v1.0', ...raw }, label: 'view.place', parseAgentMessage: parseAgentToRendererMessage });
    await emit({ channel: 'a2ui', payload: { message } });
  }
  return surfaceId;
}

function conversationFor(ports: Ports, runId: string) {
  const chat = ports.chatForRun(runId);
  if (!chat) throw new Error('Editable views require an active chat.');
  return chat;
}

const versionedPage = pageTarget.required({ revision: true });
const pageUpdate = versionedPage.extend({ patches: viewUpdate.shape.patches });

function resolvePage(ports: Ports, runId: string, raw: z.output<typeof pageTarget>, includeTrash = false) {
  const chat = conversationFor(ports, runId);
  const target = parsePageTarget(raw);
  const id = target.id ?? ports.activeViewForRun(runId);
  if (!id) throw new Error('Open a saved page or use its ID or route from page.list.');
  const { view, conversationId } = ports.store.get({ id, includeTrash });
  if (!view.saved && conversationId !== chat) throw new Error('This page is unavailable in this chat.');
  if (target.revision !== undefined && target.revision !== view.revision) throw new Error('The page changed. Read its current revision with view.get.');
  return view;
}

export function bindViewPlacement(ports: Ports) {
  return async ({ input, runId, emit }: { input: unknown; runId: string; emit?: SurfaceEmitter }) => {
    const conversationId = conversationFor(ports, runId);
    if (!emit) throw new Error('This run has no A2UI surface channel.');
    const draft = checkViewDraft(input);
    checkAgentSources(ports, draft, runId);
    const view = ports.store.create({ draft, conversationId, saved: false });
    try { return { ...pageResult(view), surfaceId: await emitPlacement(emit, view) }; }
    catch (error) { ports.store.discardPlacement(view); throw error; }
  };
}

function viewTools(ports: Ports) {
  const { store } = ports;
  const place = bindViewPlacement(ports);
  return [
    viewCommand({ id: 'view.catalog', description: 'Discover editable view components, their property schemas, and the binding contract.', risk: 'read',
      input: z.strictObject({ component: z.string().optional() }), run: ({ component }) => ({
        components: Object.entries(viewCatalog).filter(([name]) => !component || name === component)
          .map(([name, schema]) => ({ name, children: viewContainers.has(name as keyof typeof viewCatalog),
            slots: Object.keys(schema.shape), ...(component ? { props: z.toJSONSchema(schema) } : {}) })),
        taskListBinding: { node: 'tasks', slot: 'rows', source: { kind: 'query', command: 'tasks.list',
          args: { typeId: 'to-do', status: 'open', due: 'this-week', sort: 'due-asc', format: 'table', fields: ['title', 'due-date'] } }, refresh: { mode: 'onOpen' }, select: ['rows'] },
        calendarTodayBinding: { node: 'events', slot: 'rows', source: { kind: 'query', command: 'calendar.today', args: {} }, refresh: { mode: 'onOpen' }, select: ['rows'], columns: ['Event', 'Start', 'End', 'Location'] },
        bindings: 'Each binding supplies node, slot, source, and refresh. Node props are literal defaults. A select array walks the response by property or index. A top-level command argument {"$param":"name"} reads a view parameter. An action argument {"$value":"name"} reads a form field or edited rows. For a DataTable use matching column headers and tasks.list with format table and fields, as shown in taskListBinding. For record.query, pass a collection UUID and optional filter, sort, limit, offset, format or fields. For record.create, pass collection and mapped field arguments.',
        ...(!component || component === 'DataTable' ? { taskQuery: { command: 'tasks.list', arguments: z.toJSONSchema(viewTaskQuery),
          table: 'Use format "table" with fields in column order, select ["rows"], and refresh mode "onOpen" for live task rows.' } } : {}),
      }) }),
    viewCommand({ id: 'view.place', risk: 'local-reversible', description: 'Place a catalog view in the current chat as a live editable A2UI surface. Supply spec, bindings and params.',
      input: viewDraft, run: (input, runId, emit) => place({ input, runId, emit }) }),
    viewCommand({ id: 'view.get', description: 'Read the current spec, bindings, params and revision of an editable view in this chat or the active view page.', risk: 'read',
      input: pageTarget, example: {}, run: (target, runId) => {
        const view = resolvePage(ports, runId, target);
        return { ...view, ...pageResult(view) };
      } }),
    viewCommand({ id: 'view.update', risk: 'local-reversible', inverse: recordedInverse, description: 'Apply patches atomically to a view by id and current revision. The live surface updates in place.',
      input: pageUpdate, run: async (input, runId, emit) => {
        const updated = updatePage(ports, input, runId);
        const updateDataModel = { surfaceId: updated.id, path: viewRevisionPath, value: updated.revision };
        const message = validatedA2uiMessage({ message: { version: 'v1.0', updateDataModel },
          label: 'view.update', parseAgentMessage: parseAgentToRendererMessage });
        await emit?.({ channel: 'a2ui', payload: { message } }).catch((error: unknown) => {
          ports.report?.({ operation: 'views.preview.publish', error });
        });
        return updated;
      } }),
  ];
}

function pageResult(view: ViewSummary | PersistedView) {
  const { id, revision, source, pinned } = view;
  return { id, revision, title: 'spec' in view ? view.spec.title : view.title,
    source, pinned, route: pinned ? `#/view-${id}` : `#/views?view=${id}` };
}

function updatePage(ports: Ports, { patches, ...input }: z.output<typeof pageUpdate>, runId: string) {
  const { id, revision } = resolvePage(ports, runId, input);
  const saved = ports.store.patch({ id, revision }, patches, undefined,
    (draft, view) => checkAgentSources(ports, draft, runId, view));
  const result = pageResult(saved);
  if (saved.revision === revision) return result;
  return withCommandUndo(result, () => { ports.store.undo({ id, revision: saved.revision }); });
}

function pageTools(ports: Ports) {
  const { store } = ports;
  return [
    viewCommand({ id: 'page.create', risk: 'local-reversible', description: 'Create an editable page draft from a View spec and bindings. Page params default to an empty object. A new draft is revision 1: pass its id and revision to page.preview, page.pin and view.inspect.',
      input: viewDraft.extend({ params: viewDraft.shape.params.default({}) }), run: (input, runId) => {
        const conversationId = conversationFor(ports, runId);
        const draft = checkViewDraft(input);
        checkAgentSources(ports, draft, runId);
        return pageResult(store.create({ draft, conversationId, saved: false }));
      } }),
    viewCommand({ id: 'page.update', risk: 'local-reversible', inverse: recordedInverse, description: 'Customize a page in the current chat or the active saved page by applying patches against its current revision. Use view.get for its full spec.',
      input: pageUpdate,
      run: (input, runId) => updatePage(ports, input, runId) }),
    viewCommand({ id: 'page.rename', risk: 'local-reversible', inverse: recordedInverse, description: 'Rename the active page or a visible page ID. Read the current revision with view.get.',
      input: versionedPage.extend({ title: viewDraft.shape.spec.shape.title }),
      run: ({ title, ...target }, runId) => updatePage(ports, { ...target, patches: [{ op: 'title', value: title }] }, runId) }),
    viewCommand({ id: 'page.undo', risk: 'local-reversible', description: 'Undo the latest saved edit on the active page or a visible page ID.',
      input: versionedPage, run: (input, runId) => {
        const { id, revision } = resolvePage(ports, runId, input);
        return pageResult(store.undo({ id, revision }));
      } }),
    viewCommand({ id: 'page.preview', risk: 'local-reversible', description: 'Show a revision of a page as a live preview in the current chat. Actions in this preview are simulated.',
      input: pageTarget, example: {}, run: async (target, runId, emit) => {
        const view = resolvePage(ports, runId, target);
        if (!emit) throw new Error('This run has no A2UI preview channel.');
        return { ...pageResult(view), surfaceId: await emitPlacement(emit, view, true) };
      } }),
    viewCommand({ id: 'page.pin', risk: 'local-reversible', description: 'Save and pin the current revision to Custom, or unpin a page, when the user requests it. Pass the ID or route from page.create, page.list or view.get, or use the active page. Revision is optional.',
      input: pageTarget.extend({ pinned: z.boolean().optional() }),
      run: ({ pinned = true, ...target }, runId) => {
        const { id, revision } = resolvePage(ports, runId, target);
        return pageResult(store.mark({ id, revision }, pinned));
      } }),
    viewCommand({ id: 'page.list', description: 'List local saved pages with titles, page IDs, revisions, provenance and Custom pin state.',
      risk: 'read', input: z.strictObject({ trashed: z.boolean().optional() }), run: (input, runId) => {
        conversationFor(ports, runId);
        return store.list(input).map((view) => ({ ...view, ...pageResult(view) }));
      } }),
  ];
}

function manageSavedPage(ports: Ports) {
  const target = versionedPage;
  const input = z.discriminatedUnion('action', [
    pageTarget.extend({ action: z.literal('open') }),
    target.extend({ action: z.literal('save') }),
    target.extend({ action: z.literal('duplicate') }),
    target.extend({ action: z.literal('trash'), trashed: z.boolean() }),
    target.extend({ action: z.literal('move'), direction: z.enum(['up', 'down']) }),
    target.extend({ action: z.literal('undo_move') }),
  ]);
  return viewCommand({ id: 'page.manage', risk: 'local-reversible', input,
    description: 'Open, save, duplicate, trash, restore or reorder a page. Read its current revision first for changes. Use page.list to find pages in Trash.',
    run: (request, runId) => {
      const view = resolvePage(ports, runId, request, request.action === 'trash');
      if (request.action === 'open') return openSavedPage(ports, view, runId);
      const versioned = { id: view.id, revision: view.revision };
      const store = ports.store;
      switch (request.action) {
        case 'save': return pageResult(store.mark(versioned));
        case 'duplicate': return pageResult(store.duplicate(versioned));
        case 'trash': return pageResult(store.trash(versioned, request.trashed, { actor: 'agent', turn: runId }));
        case 'move': return pageResult(store.reorder(versioned, request.direction));
        case 'undo_move': return pageResult(store.undoReorder(versioned));
      }
    } });
}

function openSavedPage(ports: Ports, view: PersistedView, runId: string) {
  if (view.trashed || !view.saved) throw new Error('Choose a saved page outside Trash.');
  const result = pageResult(view);
  ports.openPage?.(result.route, runId);
  return result;
}

function collectionTools(ports: Ports) {
  return [
    viewCommand({ id: 'collection.query', input: collectionQuery, risk: 'read',
      description: 'Read a local collection by ID, with filters, sorting and pagination.',
      run: (input, runId) => { conversationFor(ports, runId); return ports.records.query(input); } }),
    viewCommand({ id: 'collection.write', risk: 'local-reversible', input: z.strictObject({ collection: z.uuid(), mutation: recordMutation }),
      description: 'Create, update, trash or restore a collection row. Get its revision from collection.query before modifying it.',
      run: ({ collection, mutation }, runId) => {
        conversationFor(ports, runId);
        return ports.records.write(collection, mutation);
      } }),
  ];
}

function discoveryTools(ports: Ports) {
  return [
    viewCommand({ id: 'template.search', description: 'Find compatible editable page templates and full plugin pages by name, use or tag. Uses catalog metadata.',
      risk: 'read', input: catalogSearch,
      run: async (input, runId) => {
        conversationFor(ports, runId);
        await ports.catalog.ready;
        return ports.catalog.search(input).map((entry) => {
          const { qualifiedId, kind, title, description, enabled, compatible, trust, version, requires } = entry;
          return { qualifiedId, kind, title, description, enabled, compatible, trust, version, requires,
            ...(entry.kind === 'page' && { page: `plugin/${entry.pluginId}/${entry.routeKey}`, granted: entry.granted, digest: entry.digest, permissions: entry.requiresPermissions }) };
        });
      } }),
    viewCommand({ id: 'template.install', risk: 'local-reversible', description: 'Prepare an install review only for kind template from template.search. For kind page, use navigation.open with its page ID, or page.pluginAccess for a reviewed page needing an owner grant.',
      input: templateSelection,
      run: async ({ contribution }, runId) => {
        conversationFor(ports, runId);
        const { entry, blockers, components } = await ports.templates.review(contribution);
        return { title: entry.title, blockers, components, collections: entry.collections,
          route: `#/custom?template=${encodeURIComponent(contribution)}` };
      } }),
    viewCommand({ id: 'collection.list', description: 'Find existing workspace collections with typed schemas and stable IDs for page bindings.',
      risk: 'read', input: z.strictObject({}), run: (_input, runId) => {
        conversationFor(ports, runId);
        return ports.records.list();
      } }),
    viewCommand({ id: 'widget.search', description: 'Find plugin widgets and their schemas. Place an enabled sandbox widget with component Widget and props {widget: qualifiedId, version, config}. Bind declared slots by node ID.',
      risk: 'read', input: catalogSearch,
      run: async (input, runId) => {
        conversationFor(ports, runId);
        await ports.catalog.ready;
        return ports.catalog.widgets(input).filter(activeWidget);
      } }),
  ];
}

export function buildViewTools(ports: Ports) {
  return [...viewTools(ports), ...pageTools(ports), manageSavedPage(ports), ...discoveryTools(ports), ...collectionTools(ports)];
}
