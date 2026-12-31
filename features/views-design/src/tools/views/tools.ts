import { CommandRefusal } from '@difm/commands';
import { pageTarget, parsePageTarget } from '@difm/contracts';
import { defineCommand, recordedInverse, revisionBinding, trashReview, withCommandUndo, jsonOutput,
  type ApprovalBinding, type ApprovalPreview, type Risk } from '@difm/commands';
import { chatRun, type ChatRunCaller } from '@difm/contracts';
import { validatedA2uiMessage } from '@jini-ai/agentic/render-surface';
import { type SurfaceEmitter } from '@jini-ai/core';
import { A2UI_DISPLAY_ONLY_PROPERTY, createLabCatalog, parseAgentToRendererMessage } from '@jini-ai/protocol/a2ui';
import { z } from 'zod';
import { viewRevisionPath } from '@difm/contracts';
import { collectionQuery, collectionSchema, recordMutation } from '@difm/contracts';
import { viewCatalog, viewContainers } from '@difm/contracts';
import { catalogSearch, templateSelection } from '@difm/contracts';
import { checkViewDraft, editableViewComponentId, lookupBinding, viewDraft, viewUpdate, type ViewSummary, type PersistedView, type ViewDraft } from '@difm/contracts';
import { viewTaskQuery } from '@difm/contracts';
import type { ContributionCatalog } from '../../adapters/views/contribution-catalog.ts';
import type { TemplateService } from '../../adapters/views/templates.ts';
import type { ViewFailure, ViewRecords } from '../../core/ports.ts';
import { activeWidget } from '../../core/views/active-widget.ts';
import { type ViewStore } from '../../adapters/views/store.ts';
import { templateCommit } from './template-commit.ts';
import { checkPageQueries } from './query-bindings.ts';

const command = defineCommand<ChatRunCaller>();

type Ports = { newId: () => string; report?: ViewFailure; openPage?: (route: string, runId: string) => unknown; records: ViewRecords; store: ViewStore; catalog: ContributionCatalog; templates: TemplateService; chatForRun: (runId: string) => string | undefined;
  activeViewForRun: (runId: string) => string | undefined; allowedImage: (runId: string, reference: string) => boolean; allowedSource?: (runId: string, reference: string) => boolean };
const catalogId = createLabCatalog({}).catalogId;

function viewCommand<S extends z.ZodType>({ id, description, input, risk, inverse, example, run, ...review }: {
  id: string; description: string; input: S; risk: 'read' | 'local-reversible'; inverse?: typeof recordedInverse;
  example?: z.input<S>;
  run: (input: z.output<S>, runId: string, emit?: SurfaceEmitter) => unknown;
  riskFor?: (input: z.output<S>, caller: ChatRunCaller) => Risk;
  approvalBinding?: ApprovalBinding<ChatRunCaller>;
  approval?: (input: z.output<S>, caller: ChatRunCaller) => ApprovalPreview;
}) {
  const inputSchema = { ...z.toJSONSchema(input, { target: 'draft-7', io: 'input' }), ...(example === undefined ? {} : { examples: [example] }) };
  return command({ id, description, input, inputSchema, risk, inverse, example, output: jsonOutput, ...review,
    // The old MCP projection did not forward capability metadata for these view tools.
    apply: async (data, caller) => {
      const { runId, options } = chatRun(caller);
      return run(data, runId, options?.emitSurface);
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
    throw new CommandRefusal('INPUT', 'Use an approved Library image reference from this chat.');
  }
}

// A wrong filter value saved here would leave the page empty, so the assistant is told while it can still fix it.
function checkAgentSources(ports: Ports, draft: ViewDraft, runId: string, previous?: ViewDraft) {
  checkPageQueries(ports.records, draft, previous);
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
  if (!ports.allowedSource?.(runId, reference)) throw new CommandRefusal('INPUT', 'Use a shared Library file or a document attached to the current chat.');
}

async function emitPlacement(emit: SurfaceEmitter, { id, spec }: PersistedView, newId: () => string, preview = false) {
  const surfaceId = newId();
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
  if (!chat) throw new CommandRefusal('INPUT', 'Editable views require an active chat.');
  return chat;
}

const versionedPage = pageTarget.required({ revision: true });
const pageUpdate = versionedPage.extend({ patches: viewUpdate.shape.patches });

function checkPageRevision(view: PersistedView, revision: number | undefined, includeTrash: boolean) {
  const stale = revision !== undefined && revision !== view.revision;
  // view.get cannot supply the revision needed for a restore.
  if (view.trashed && (!includeTrash || stale)) {
    throw new CommandRefusal('INPUT', 'This page is in Trash. Read its current revision with page.list using {"trashed":true}, then restore it with page.manage using action "trash" and trashed false.');
  }
  if (stale) throw new CommandRefusal('INPUT', 'The page changed. Read its current revision with view.get.');
}

function resolvePage(ports: Ports, runId: string, raw: z.output<typeof pageTarget>, includeTrash = false) {
  const chat = conversationFor(ports, runId);
  const target = parsePageTarget(raw);
  const id = target.id ?? ports.activeViewForRun(runId);
  if (!id) throw new CommandRefusal('INPUT', 'Open a saved page or use its ID or route from page.list.');
  const { view, conversationId } = ports.store.get({ id, includeTrash: true });
  if (!view.saved && conversationId !== chat) throw new CommandRefusal('INPUT', 'This page is unavailable in this chat.');
  checkPageRevision(view, target.revision, includeTrash);
  return view;
}

export function bindViewPlacement(ports: Ports) {
  return async ({ input, runId, emit }: { input: unknown; runId: string; emit?: SurfaceEmitter }) => {
    const conversationId = conversationFor(ports, runId);
    if (!emit) throw new CommandRefusal('INPUT', 'This run has no A2UI surface channel.');
    const draft = checkViewDraft(input);
    checkAgentSources(ports, draft, runId);
    const view = ports.store.create({ draft, conversationId, saved: false });
    try { return { ...pageResult(view), surfaceId: await emitPlacement(emit, view, ports.newId) }; }
    catch (error) { ports.store.discardPlacement(view); throw error; }
  };
}

function viewTools(ports: Ports) {
  const { store } = ports;
  const place = bindViewPlacement(ports);
  return [
    viewCommand({ id: 'view.catalog', description: 'List editable view components, their property schemas, and the binding contract.\nUse when: Looking up which component types, slots, or binding shapes are valid before calling view.place, page.create, view.update, or page.update.\nDon\'t use when: Searching for ready-made page templates or plugin widgets — use template.search or widget.search instead; reading an existing view — use view.get instead.\nArguments: Optional component (exact component name to filter by and include its JSON Schema props). Omit to list all components with names, children flags, and slot names.\nReturns: Object with components (array of name, children, slots, and optional props schema), taskListBinding, calendarTodayBinding, bindings (contract text), and optional taskQuery.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid arguments, or UNAVAILABLE if disabled.\nKeywords: view components, page building blocks, binding schema. Examples: "What components can I put on a custom page?"; "How do I bind a table to my tasks?".', risk: 'read',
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
    viewCommand({ id: 'view.place', risk: 'local-reversible', description: 'Place a live editable A2UI view surface directly in the current chat.\nUse when: Showing an interactive, editable view card inside the chat conversation from a spec, bindings, and params.\nDon\'t use when: Creating a page draft without placing a live chat surface — use page.create instead; showing a simulated preview of an existing page — use page.preview instead; patching an existing view — use view.update instead.\nArguments: spec (layout with title, root, nodes), bindings (array of node/slot bindings), and params (parameter map). Image/Document/Spreadsheet references must be approved for the current chat.\nReturns: Object with id, revision, title, source, pinned, route, and surfaceId.\nSide effects: Creates an unsaved editable view record for this chat and emits an A2UI surface message; discards the record if surface emission fails. Does not save or pin the view.\nFails when: Throws CommandRefusal with code INPUT if there is no active chat, no A2UI surface channel, an unapproved Library/document reference, or an invalid draft; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: show interactive view, live chat widget, place view card. Examples: "Show an interactive dashboard right here in chat"; "Put a live task table in this conversation".',
      input: viewDraft, run: (input, runId, emit) => place({ input, runId, emit }) }),
    viewCommand({ id: 'view.get', description: 'Read the full spec, bindings, params, and current revision of an editable view or page.\nUse when: Inspecting a view\'s layout or obtaining its current revision before calling view.update, page.update, page.rename, page.undo, or page.manage.\nDon\'t use when: Listing all saved pages — use page.list or view.list instead; discovering available component schemas — use view.catalog instead.\nArguments: Optional id (page UUID), route (hash route like /view-<uuid> or /views?view=<uuid>), and revision (positive integer to assert). Omit all to read the active view page.\nReturns: PersistedView object with id, revision, title, spec, bindings, params, saved, pinned, canUndo, source, trashed, pinOrder, publishedRevision, and route.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if there is no active chat, no target/active page, an unsaved page from another chat, or a revision mismatch; Error if the page is unavailable or in Trash; UNAVAILABLE if disabled.\nKeywords: inspect page layout, read view definition, get page revision. Examples: "Show me how this custom page is set up"; "Check the current version of my tracker page".', risk: 'read',
      input: pageTarget, example: {}, run: (target, runId) => {
        const view = resolvePage(ports, runId, target);
        return { ...view, ...pageResult(view) };
      } }),
    viewCommand({ id: 'view.update', risk: 'local-reversible', inverse: recordedInverse, description: 'Apply atomic patches to an editable view and refresh its live A2UI surface in place.\nUse when: Editing a live view placed in chat or an active view page (changing title, root, nodes, bindings, or params) and pushing the new revision to the live surface.\nDon\'t use when: Editing a page without emitting a live A2UI surface revision update — use page.update instead; only renaming the title — use page.rename instead; undoing the last edit — use page.undo instead.\nArguments: Required revision (positive integer from view.get) and patches (1-120 patch ops: title, root, putNode, removeNode, putBinding, removeBinding, setParam, removeParam), plus optional id or route (defaults to active view).\nReturns: Object with id, revision, title, source, pinned, and route.\nSide effects: Persists the patched view at the next revision (undoable), updates view history, and emits an A2UI revision update. Does not save or pin an unsaved draft.\nFails when: Throws CommandRefusal with code INPUT if there is no active chat, missing target, unapproved source/image, invalid draft, or stale revision; StaleInverseError on concurrent edit; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: edit live view, patch view surface, update chat widget. Examples: "Add a summary card to the view in chat"; "Change the filter on this live dashboard".',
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
    source, pinned, route: pinned ? `/view-${id}` : `/views?view=${id}` };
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
    viewCommand({ id: 'page.create', risk: 'local-reversible', description: 'Create an unsaved editable page draft from a View spec and optional bindings and params.\nUse when: Building a new custom page draft that will be previewed with page.preview, inspected with view.inspect, or saved/pinned with page.pin or page.manage.\nDon\'t use when: Placing a live interactive surface directly into chat — use view.place instead; loading a built-in sample view — use view.samples.load instead; installing a plugin template — use template.install instead.\nArguments: spec (title, root, nodes), optional bindings (defaults to [] for a static page), and optional params (defaults to {}). Image/Document/Spreadsheet references must be approved for the current chat.\nReturns: Object with id, revision (starts at 1), title, source, pinned, and route.\nSide effects: Stores a new unsaved view draft linked to the current chat. Does not pin it to Custom, save it permanently, or show a chat preview.\nFails when: Throws CommandRefusal with code INPUT if there is no active chat, an unapproved Library/document reference, or invalid draft schema; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: create custom page, build new view, make page draft. Examples: "Build a custom page to track my weekly goals"; "Draft a new dashboard page for my projects".',
      input: viewDraft.extend({ bindings: viewDraft.shape.bindings.default([]), params: viewDraft.shape.params.default({}) }), run: (input, runId) => {
        const conversationId = conversationFor(ports, runId);
        const draft = checkViewDraft(input);
        checkAgentSources(ports, draft, runId);
        return pageResult(store.create({ draft, conversationId, saved: false }));
      } }),
    viewCommand({ id: 'page.update', risk: 'local-reversible', inverse: recordedInverse, description: 'Customize an editable page by applying patches against its current revision.\nUse when: Updating layout nodes, bindings, params, or title of a page in the current chat or the active saved page.\nDon\'t use when: Updating a live A2UI surface placed in chat so it refreshes in place — use view.update instead; only changing the page title — use page.rename instead; reverting the last edit — use page.undo instead.\nArguments: Required revision (positive integer from view.get) and patches (1-120 patch ops), plus optional id or route (defaults to active view).\nReturns: Object with id, revision, title, source, pinned, and route.\nSide effects: Persists the patched page at the next revision (undoable) and records prior state in history. Does not emit a live A2UI surface update or change pin state.\nFails when: Throws CommandRefusal with code INPUT if there is no active chat, missing target, unapproved image/document reference, invalid draft, or stale revision; StaleInverseError on concurrent edit; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: edit custom page, modify page layout, update saved view. Examples: "Add a checklist to my custom dashboard page"; "Remove the chart section from this page".',
      input: pageUpdate,
      run: (input, runId) => updatePage(ports, input, runId) }),
    viewCommand({ id: 'page.rename', risk: 'local-reversible', inverse: recordedInverse, description: 'Rename the active editable page or a specified page ID.\nUse when: The user wants to change only the title of a custom page or view draft.\nDon\'t use when: Changing layout nodes, bindings, or params — use page.update or view.update instead.\nArguments: Required revision (positive integer from view.get) and title (non-empty string), plus optional id or route (defaults to active view).\nReturns: Object with id, revision, title, source, pinned, and route.\nSide effects: Updates the page title, increments its revision, and records an undoable history entry. Does not change layout, pin state, or saved status.\nFails when: Throws CommandRefusal with code INPUT if there is no active chat, missing target, invalid title, or stale revision; StaleInverseError on concurrent edit; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: rename page, change view title, update page name. Examples: "Rename this custom page to Weekly Review"; "Change the title of my tracker view".',
      input: versionedPage.extend({ title: viewDraft.shape.spec.shape.title }),
      run: ({ title, ...target }, runId) => updatePage(ports, { ...target, patches: [{ op: 'title', value: title }] }, runId) }),
    viewCommand({ id: 'page.undo', risk: 'local-reversible', description: 'Undo the latest saved edit on the active page or a specified page ID.\nUse when: Reverting the most recent content edit made to a custom page or chat view draft.\nDon\'t use when: Undoing a sidebar pin reorder — use page.manage with action "undo_move" instead; restoring a saved view outside chat context — use view.undo instead.\nArguments: Required revision (positive integer from view.get), plus optional id or route (defaults to active view).\nReturns: Object with id, revision, title, source, pinned, and route.\nSide effects: Restores the previous draft from the page\'s edit history and increments revision. Does not undo pin-order moves or trash state.\nFails when: Throws CommandRefusal with code INPUT if there is no active chat, missing target, or stale revision; Error if there are no edits to undo; StaleInverseError on concurrent edit; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: undo page edit, revert view change, roll back page. Examples: "Undo my last change to this page"; "Go back to the previous version of that view".',
      input: versionedPage, run: (input, runId) => {
        const { id, revision } = resolvePage(ports, runId, input);
        return pageResult(store.undo({ id, revision }));
      } }),
    viewCommand({ id: 'page.preview', risk: 'local-reversible', description: 'Show a page as a live preview surface in the current chat with simulated actions.\nUse when: Letting the user preview an existing page draft or saved page inside chat before saving or pinning it.\nDon\'t use when: Creating and placing a brand-new live editable view from a draft spec — use view.place instead; opening a saved page in the workspace — use page.manage with action "open" instead.\nArguments: Optional id (page UUID), route, and revision (positive integer). Omit all to preview the active view.\nReturns: Object with id, revision, title, source, pinned, route, and surfaceId.\nSide effects: Emits a preview-mode A2UI surface to the current chat. Does not modify, save, or pin the page; preview actions are simulated.\nFails when: Throws CommandRefusal with code INPUT if there is no active chat, no target/active page, no A2UI preview channel, or a revision mismatch; Error if the page is unavailable or in Trash; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: preview custom page, show page draft, live preview. Examples: "Show me a preview of that page in chat"; "Let me see how my draft looks before saving".',
      input: pageTarget, example: {}, run: async (target, runId, emit) => {
        const view = resolvePage(ports, runId, target);
        if (!emit) throw new CommandRefusal('INPUT', 'This run has no A2UI preview channel.');
        return { ...pageResult(view), surfaceId: await emitPlacement(emit, view, ports.newId, true) };
      } }),
    viewCommand({ id: 'page.pin', risk: 'local-reversible', description: 'Save and pin a page to Custom in the sidebar, or unpin it.\nUse when: The user asks to pin a draft or saved page to Custom or unpin a pinned custom page.\nDon\'t use when: Saving a page without changing its pin state, or reordering pinned pages — use page.manage instead; pinning a saved view outside an active chat — use view.pin instead.\nArguments: Optional id or route (defaults to active view), optional revision (positive integer), and optional pinned (boolean, defaults to true).\nReturns: Object with id, revision, title, source, pinned, and route.\nSide effects: Marks the page as saved, sets its pinned state and pinOrder if newly pinned, and increments revision when state changes. Does not alter layout or content.\nFails when: Throws CommandRefusal with code INPUT if there is no active chat, missing target, or revision mismatch; StaleInverseError on concurrent edit; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: pin custom page, add to sidebar, unpin view. Examples: "Pin this page to my sidebar"; "Unpin the project dashboard from Custom".',
      input: pageTarget.extend({ pinned: z.boolean().optional() }),
      run: ({ pinned = true, ...target }, runId) => {
        const view = resolvePage(ports, runId, target);
        if (!view.saved) checkPageQueries(ports.records, view);
        return pageResult(store.mark({ id: view.id, revision: view.revision }, pinned));
      } }),
    viewCommand({ id: 'page.list', description: 'List saved local custom pages with IDs, titles, revisions, sources, pin state, and routes.\nUse when: Finding saved custom pages or pages in Trash from a chat turn to get an id, route, or revision for view.get, page.update, page.pin, or page.manage.\nDon\'t use when: Listing built-in sample views — use view.samples.list instead; searching installable plugin templates or plugin pages — use template.search instead; reading one page\'s full spec — use view.get instead.\nArguments: Optional trashed (boolean; omit or false for active saved pages, true for pages in Trash).\nReturns: Array of page summary objects, each with id, title, revision, source, pinned, pinOrder, trashed, and route.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if there is no active chat or arguments are invalid; UNAVAILABLE if disabled.\nKeywords: list custom pages, saved views, pages in trash. Examples: "What custom pages do I have saved?"; "Show me custom pages I put in the trash".',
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
  const reviewed = (request: z.output<typeof input>, caller: ChatRunCaller) => resolvePage(ports, chatRun(caller).runId, request, true);
  return viewCommand({ id: 'page.manage', risk: 'local-reversible', input,
    // Only a move to Trash by the assistant asks; opening, saving, moving and restoring do not.
    riskFor: (request, { actor }) => actor === 'agent' && request.action === 'trash' && request.trashed ? 'destructive' : 'local-reversible',
    approvalBinding: revisionBinding('1', 'page.manage', input, (request, caller: ChatRunCaller) => {
      const { id, revision } = reviewed(request, caller);
      return JSON.stringify([id, revision]);
    }),
    approval: (request, caller) => trashReview('page', reviewed(request, caller).spec.title),
    description: 'Open, save, duplicate, trash (after owner approval in chat), restore, or reorder a custom page.\nUse when: Opening a saved page in the workspace, saving an unsaved draft, duplicating a page, moving a saved page to/from Trash, or moving a pinned page up/down (or undoing that move).\nDon\'t use when: Editing layout or content — use page.update instead; renaming a page — use page.rename instead; pinning or unpinning — use page.pin instead; undoing a content edit — use page.undo instead.\nArguments: Required action ("open", "save", "duplicate", "trash", "move", or "undo_move"), optional id or route (defaults to active view), required revision (positive integer from view.get/page.list) for every action except "open", trashed (boolean) for "trash", and direction ("up" or "down") for "move".\nReturns: Object with id, revision, title, source, pinned, and route.\nSide effects: Opens the page route, or mutates saved/trashed/pinOrder state or creates a duplicate copy. Does not permanently delete pages.\nFails when: Throws CommandRefusal with code INPUT if there is no active chat, missing target, trying to open an unsaved/trashed page, or stale revision; Error if trashing an unsaved page, restoring a page not in Trash, or undoing an expired move; StaleInverseError on concurrent edit; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: open custom page, duplicate view, trash or restore page, reorder pinned page. Examples: "Open my weekly dashboard page"; "Move my tracker page to the trash".',
    run: (request, runId) => {
      const view = resolvePage(ports, runId, request, request.action === 'trash');
      if (request.action === 'open') return openSavedPage(ports, view, runId);
      const versioned = { id: view.id, revision: view.revision };
      const store = ports.store;
      switch (request.action) {
        case 'save':
          checkPageQueries(ports.records, view);
          return pageResult(store.mark(versioned));
        case 'duplicate': return pageResult(store.duplicate(versioned));
        case 'trash': return pageResult(store.trash(versioned, request.trashed, { actor: 'agent', turn: runId }));
        case 'move': return pageResult(store.reorder(versioned, request.direction));
        case 'undo_move': return pageResult(store.undoReorder(versioned));
      }
    } });
}

function openSavedPage(ports: Ports, view: PersistedView, runId: string) {
  if (view.trashed || !view.saved) throw new CommandRefusal('INPUT', 'Choose a saved page outside Trash.');
  const result = pageResult(view);
  ports.openPage?.(result.route, runId);
  return result;
}

type RowWrite = { collection: string; mutation: z.output<typeof recordMutation> };

// A delete removes a row, and so does undoing the change that created it.
function removedRow(records: ViewRecords, { collection, mutation }: RowWrite) {
  if (mutation.operation !== 'delete' && mutation.operation !== 'undo') return undefined;
  const row = records.row(collection, mutation.row);
  if (!row?.values || (mutation.operation === 'undo' && !row.undoRemoves)) return undefined;
  return { values: row.values, revision: row.revision, restorable: mutation.operation === 'delete' };
}

function rowRemovalReview(records: ViewRecords, input: RowWrite): ApprovalPreview {
  const row = removedRow(records, input);
  if (!row) throw new CommandRefusal('INPUT', 'This row changed. Read it again with collection.query.');
  const { title, fields } = records.get(input.collection);
  const named = fields.flatMap(({ id, title: label }) => row.values[id] == null ? [] : [`${label}: ${row.values[id]}`]);
  const after = row.restorable ? 'You can restore it from the deleted rows of this collection.' : 'It cannot be restored.';
  return { title: 'Delete row?', confirmLabel: 'Delete row', detail: `${title}\n${named.slice(0, 4).join('\n')}\n\n${after}` };
}

function collectionTools(ports: Ports) {
  const write = z.strictObject({ collection: z.uuid(), mutation: recordMutation });
  return [
    viewCommand({ id: 'collection.create', input: collectionSchema, risk: 'local-reversible',
      description: 'Create an empty local collection for a custom page when collection.list has no suitable match. Pass a short schema id, title and fields with unique ids, titles and types. For a status field include options and set statusField to its id. Returns the new collection UUID as id. Use that UUID for Collection props, record.query bindings and collection.write. Each call creates a separate collection.\nKeywords: create collection, define collection schema. Examples: "Create an empty collection for job applications"; "Define a new collection with company and status fields".',
      example: { id: 'jobs', title: 'Applications', fields: [{ id: 'company', title: 'Company', type: 'text' }] },
      run: (schema, runId) => {
        conversationFor(ports, runId);
        return { id: ports.records.create(schema) };
      } }),
    viewCommand({ id: 'collection.query', input: collectionQuery, risk: 'read',
      description: 'Query rows from a local workspace collection with optional filtering, sorting, and pagination.\nUse when: Reading records from a collection or obtaining row IDs and rowRevision values before calling collection.write.\nDon\'t use when: Listing available collections and their schemas — use collection.list instead; creating, updating, or deleting rows — use collection.write instead.\nArguments: Required collection (UUID from collection.list or @key reference), plus optional filter (key-value map), sort ({ field, direction: "asc"|"desc" }), limit (1-100), offset (0-100000), format ("collection" or "table"), and fields (1-20 field IDs).\nReturns: Collection query result (schema, rows with id/revision/values/canUndo, deleted, more, or table rows when format is "table").\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if there is no active chat or arguments fail schema validation; Error if the collection does not exist or filter/sort fields are invalid; UNAVAILABLE if disabled.\nKeywords: read collection rows, query records, filter table data. Examples: "Show me all open items in my contacts collection"; "Find the latest entries in my reading list".',
      run: (input, runId) => { conversationFor(ports, runId); return ports.records.query(input); } }),
    viewCommand({ id: 'collection.write', risk: 'local-reversible', input: write,
      // Only removing a row asks; adding, editing and restoring one do not.
      riskFor: (input, { actor }) => actor === 'agent' && removedRow(ports.records, input) ? 'destructive' : 'local-reversible',
      approvalBinding: revisionBinding('1', 'collection.write', write, ({ collection, mutation }) =>
        JSON.stringify(mutation.operation === 'create' ? null : ports.records.row(collection, mutation.row) ?? null)),
      approval: (input) => rowRemovalReview(ports.records, input),
      description: 'Create, patch, delete, or undo a row in a local workspace collection. Removing a row (delete, or undoing its creation) runs after owner approval in chat.\nUse when: Adding a new record to a collection, updating field values on an existing row, soft-deleting a row, or undoing a row change.\nDon\'t use when: Reading rows or checking current rowRevision values — use collection.query instead; discovering collection IDs and field schemas — use collection.list instead.\nArguments: Required collection (UUID from collection.list) and mutation with operation ("create" with values; "patch" with row UUID, rowRevision, and values; "delete" or "undo" with row UUID and rowRevision from collection.query).\nReturns: Result returned by the workspace record store for the applied row mutation.\nSide effects: Creates, updates, soft-deletes, or reverts one row in the local collection database. Does not modify the collection schema.\nFails when: Throws CommandRefusal with code INPUT if there is no active chat or schema validation fails; Error or StaleInverseError if the collection/row is missing, values violate field types, or rowRevision is stale; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: add collection row, update record, delete collection item. Examples: "Add a new entry to my reading list collection"; "Update the status on that collection row".',
      run: ({ collection, mutation }, runId) => {
        conversationFor(ports, runId);
        return ports.records.write(collection, mutation);
      } }),
  ];
}

function discoveryTools(ports: Ports) {
  return [
    viewCommand({ id: 'template.search', description: 'Search compatible editable page templates and full plugin pages by name, use, or tag.\nUse when: Finding installable page templates (for template.install) or full plugin pages (for navigation.open or page.pluginAccess) in the contribution catalog.\nDon\'t use when: Searching for embeddable plugin widgets — use widget.search instead; listing built-in sample views — use view.samples.list instead; listing already saved pages — use page.list instead.\nArguments: Optional query (string, max 160 chars). Omit to list all catalog templates and plugin pages.\nReturns: Array of matches with qualifiedId, kind ("template" or "page"), title, description, enabled, compatible, trust, version, requires, and for kind "page": page route, granted, digest, and permissions.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if there is no active chat or query is invalid; UNAVAILABLE if disabled.\nKeywords: find page templates, browse plugin pages, view templates. Examples: "Are there any templates for a habit tracker?"; "Search for available plugin pages".',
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
    viewCommand({ id: 'template.install', risk: 'local-reversible', description: 'Prepare an installation review for a kind "template" contribution from template.search.\nUse when: Reviewing blockers, components, collections, and the install review route for a template found via template.search.\nDon\'t use when: Opening a kind "page" plugin page — use navigation.open with its page ID instead; granting access to a reviewed plugin page — use page.pluginAccess instead; loading a built-in sample — use view.samples.load instead.\nArguments: Required contribution (qualifiedId string of a kind "template" result from template.search).\nReturns: Object with reviewId (pass to template.commit), title, blockers (string array), components (component/widget list), collections (schemas), and route (/custom?template=...).\nSide effects: Registers a short-lived (10-minute) install review token in memory. Does not install the template, create collections, or enable plugins.\nFails when: Throws CommandRefusal with code INPUT if there is no active chat, contribution is missing, not found, or is a plugin page rather than a template; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: install page template, review template, add template page. Examples: "Set up that budget tracker template"; "Check what is needed to install this page template".',
      input: templateSelection,
      run: async ({ contribution }, runId) => {
        const chat = conversationFor(ports, runId);
        const { token: reviewId, entry, blockers, components } = await ports.templates.review(contribution, chat);
        return { reviewId, title: entry.title, blockers, components, collections: entry.collections,
          route: `/custom?template=${encodeURIComponent(contribution)}` };
      } }),
    viewCommand({ id: 'collection.list', description: 'List local workspace collections with their typed field schemas and stable UUIDs.\nUse when: Discovering existing collections and their IDs/fields before querying rows with collection.query, writing rows with collection.write, or binding a page component.\nDon\'t use when: Reading rows inside a specific collection — use collection.query instead; writing records — use collection.write instead.\nArguments: None (empty object {}).\nReturns: Array of workspace collection definitions with stable UUIDs, titles, fields, and optional statusField.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if there is no active chat or extra fields are provided; UNAVAILABLE if disabled.\nKeywords: list collections, data tables, collection schemas. Examples: "What collections do I have in my workspace?"; "Find the ID of my contacts table".',
      risk: 'read', input: z.strictObject({}), run: (_input, runId) => {
        conversationFor(ports, runId);
        return ports.records.list();
      } }),
    viewCommand({ id: 'widget.search', description: 'Search enabled, compatible plugin widgets and their props/binding schemas.\nUse when: Finding plugin widgets to embed in a custom view using component "Widget" with props { widget: qualifiedId, version, config }.\nDon\'t use when: Looking up built-in view components — use view.catalog instead; searching page templates or full plugin pages — use template.search instead.\nArguments: Optional query (string, max 160 chars). Omit to list all active widgets.\nReturns: Array of active WidgetEntry objects with qualifiedId, title, description, version, propsSchema, bindingSlots, events, contexts, and capabilities.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if there is no active chat or query is invalid; UNAVAILABLE if disabled.\nKeywords: find widgets, plugin widgets, embeddable components. Examples: "What plugin widgets can I add to my page?"; "Search for a weather widget".',
      risk: 'read', input: catalogSearch,
      run: async (input, runId) => {
        conversationFor(ports, runId);
        await ports.catalog.ready;
        return ports.catalog.widgets(input).filter(activeWidget);
      } }),
  ];
}

export function buildViewTools(ports: Ports) {
  return [...viewTools(ports), ...pageTools(ports), manageSavedPage(ports), ...discoveryTools(ports), templateCommit(ports), ...collectionTools(ports)];
}
