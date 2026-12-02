import { randomUUID } from 'node:crypto';
import { validatedA2uiMessage } from '@jini-ai/agentic/render-surface';
import { ToolInputError, type SurfaceEmitter, type ToolRegistration } from '@jini-ai/core';
import { A2UI_DISPLAY_ONLY_PROPERTY, createLabCatalog, parseAgentToRendererMessage } from '@jini-ai/protocol/a2ui';
import { z } from 'zod';
import { viewRevisionPath } from '../../contracts/chat-ag-ui.ts';
import { viewCatalog, viewContainers } from '../../contracts/view-catalog.ts';
import { checkViewDraft, editableViewComponentId, lookupBinding, viewDraft, viewUpdate, type PersistedView, type ViewDraft } from '../../contracts/views.ts';
import { applyViewPatches, type ViewStore } from './store.ts';

type Ports = { store: ViewStore; chatForRun: (runId: string) => string | undefined;
  activeViewForRun: (runId: string) => string | undefined; allowedImage: (runId: string, reference: string) => boolean };
const catalogId = createLabCatalog({}).catalogId;

function tool<S extends z.ZodType>({ id, description, schema, readOnly = false, run }: {
  id: string; description: string; schema: S; readOnly?: boolean;
  run: (input: z.output<S>, runId: string, emit?: SurfaceEmitter) => unknown;
}): ToolRegistration {
  return {
    descriptor: { id, description, readOnly, inputSchema: z.toJSONSchema(schema, { target: 'draft-7' }) },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async ({ input, run: context, signal }, options) => {
      const parsed = schema.safeParse(input);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new ToolInputError({ message: `Invalid view input at ${issue?.path.join('.') || 'input'}. ${issue?.message}` });
      }
      signal.throwIfAborted();
      try { return await run(parsed.data, context.id, options?.emitSurface); }
      catch (error) { throw new ToolInputError({ message: error instanceof Error ? error.message : 'View operation failed.' }); }
    },
  };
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

function checkAgentImages(ports: Ports, draft: ViewDraft, runId: string, previous?: ViewDraft) {
  for (const node of draft.spec.nodes) {
    if (node.component !== 'Image') continue;
    const input = imageInput(draft, node);
    const existing = previous?.spec.nodes.find(({ id, component }) => id === node.id && component === 'Image');
    if (previous && existing && JSON.stringify(imageInput(previous, existing)) === JSON.stringify(input)) continue;
    assertAgentImage(ports, input, runId);
  }
}

async function emitPlacement(emit: SurfaceEmitter, { id, spec }: PersistedView) {
  const surfaceId = randomUUID();
  const messages = [
    { createSurface: { surfaceId, catalogId, surfaceProperties: { [A2UI_DISPLAY_ONLY_PROPERTY]: true } } },
    { updateComponents: { surfaceId, components: [{ id: 'root', component: editableViewComponentId, viewId: id, title: spec.title }] } },
  ];
  for (const raw of messages) {
    const message = validatedA2uiMessage({ message: { version: 'v1.0', ...raw }, label: 'view.place', parseAgentMessage: parseAgentToRendererMessage });
    await emit({ channel: 'a2ui', payload: { message } });
  }
  return surfaceId;
}

function conversationFor(ports: Ports, runId: string, viewId?: string) {
  const chat = ports.chatForRun(runId);
  if (!chat) throw new Error('Editable views require an active chat.');
  if (viewId && viewId === ports.activeViewForRun(runId) && ports.store.get({ id: viewId }).view.saved) return undefined;
  return chat;
}

export function bindViewPlacement(ports: Ports) {
  return async ({ input, runId, emit }: { input: unknown; runId: string; emit?: SurfaceEmitter }) => {
    const conversationId = conversationFor(ports, runId);
    if (!emit) throw new Error('This run has no A2UI surface channel.');
    const draft = checkViewDraft(input);
    checkAgentImages(ports, draft, runId);
    const view = ports.store.create({ draft, conversationId, saved: false });
    try { return { id: view.id, revision: view.revision, surfaceId: await emitPlacement(emit, view) }; }
    catch (error) { ports.store.discardPlacement(view); throw error; }
  };
}

export function buildViewTools(ports: Ports) {
  const { store } = ports;
  const place = bindViewPlacement(ports);
  return [
    tool({ id: 'view.catalog', description: 'Discover editable view components, their property schemas, and the binding contract.', readOnly: true,
      schema: z.strictObject({ component: z.string().optional() }), run: ({ component }) => ({
        components: Object.entries(viewCatalog).filter(([name]) => !component || name === component)
          .map(([name, schema]) => ({ name, children: viewContainers.has(name as keyof typeof viewCatalog),
            slots: Object.keys(schema.shape), ...(component ? { props: z.toJSONSchema(schema) } : {}) })),
        bindings: 'Each binding supplies node, slot, source, and refresh. Node props are literal defaults. A select array walks the response by property or index. A top-level command argument {"$param":"name"} reads a view parameter. An action argument {"$value":"name"} reads a form field or the edited table rows or checklist items.',
      }) }),
    tool({ id: 'view.place', description: 'Place a catalog view in the current chat as a live editable A2UI surface. Supply spec, bindings and params.',
      schema: viewDraft, run: (input, runId, emit) => place({ input, runId, emit }) }),
    tool({ id: 'view.get', description: 'Read the current spec, bindings, params and revision of an editable view in this chat or the active view page.', readOnly: true,
      schema: z.strictObject({ id: z.uuid() }), run: ({ id }, runId) => store.get({ id, conversationId: conversationFor(ports, runId, id) }).view }),
    tool({ id: 'view.update', description: 'Apply patches atomically to a view by id and current revision. The live surface updates in place.',
      schema: viewUpdate, run: async ({ patches, ...target }, runId, emit) => {
        const conversationId = conversationFor(ports, runId, target.id);
        const { view } = store.current(target, conversationId);
        const draft = applyViewPatches(view, patches);
        checkAgentImages(ports, draft, runId, view);
        const updated = store.edit(target, draft, conversationId);
        const updateDataModel = { surfaceId: updated.id, path: viewRevisionPath, value: updated.revision };
        const message = validatedA2uiMessage({ message: { version: 'v1.0', updateDataModel },
          label: 'view.update', parseAgentMessage: parseAgentToRendererMessage });
        await emit?.({ channel: 'a2ui', payload: { message } }).catch(() => {
          console.warn('[difm] Could not deliver the saved View revision to chat.');
        });
        return { id: updated.id, revision: updated.revision };
      } }),
  ];
}
