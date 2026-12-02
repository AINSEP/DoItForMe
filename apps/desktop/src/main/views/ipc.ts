import type { IpcMain, IpcMainInvokeEvent, Shell } from 'electron';
import { z } from 'zod';
import type { TrashService } from '../trash/service.ts';
import { registerAction, registerNativeAction } from '../commands/actions.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
import { publicViewLink, viewAction, viewKey } from '../../contracts/view-catalog.ts';
import { draftOf, viewChannels, viewRequest, type ViewRequest } from '../../contracts/views.ts';
import { viewArguments } from './arguments.ts';
import type { bindViewResolution } from './resolve.ts';
import { updateLiteralSlot, type ViewStore } from './store.ts';

type Action = Extract<ViewRequest, { type: 'action' }>;
type Ports = { store: ViewStore; resolve: ReturnType<typeof bindViewResolution>; shell: Pick<Shell, 'openExternal'> };

async function runViewAction({ store, shell }: Ports, input: Action) {
  const { view } = store.current(input);
  const node = view.spec.nodes.find(({ id }) => id === input.node);
  const action = viewAction.parse(node?.props[input.slot]);
  const args = viewArguments(action.args, view.params, input.values);
  if (action.command === 'link.open') {
    const { url } = z.strictObject({ url: publicViewLink }).parse(args);
    await shell.openExternal(new URL(url).href);
  } else {
    const changes = z.record(viewKey, z.json()).parse(args);
    store.edit(input, { ...draftOf(view), params: { ...view.params, ...changes } });
  }
  return { complete: true as const };
}

function handleView(ports: Ports, input: Exclude<ViewRequest, { type: 'delete' }>) {
  const { store } = ports;
  switch (input.type) {
    case 'list': return store.list();
    case 'get': return store.get(input).view;
    case 'create': return store.create({ draft: input.draft, saved: true });
    case 'edit': return store.edit(input, input.draft);
    case 'save': return store.mark(input);
    case 'pin': return store.mark(input, input.pinned);
    case 'undo': return store.undo(input);
    default: return interactWithView(ports, input);
  }
}

function interactWithView(ports: Ports, input: Extract<ViewRequest, { type: 'resolve' | 'action' | 'writeSlot' }>) {
  const { store, resolve } = ports;
  switch (input.type) {
    case 'resolve': return resolve(input);
    case 'action': return runViewAction(ports, input);
    case 'writeSlot': return store.edit(input, updateLiteralSlot({ view: store.current(input).view,
      nodeId: input.node, slot: input.slot, value: input.value }));
  }
}

export function registerViewsIpc({ ipcMain, assertSender, registry, trash, ...ports }: Ports & {
  registry: DesktopRegistry; trash: TrashService; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const viewerCommand = { get: 'readLocal', list: 'listLocal' } as const;
  const nameFor = (type: ViewRequest['type']) => 'view.' + (type in viewerCommand ? viewerCommand[type as keyof typeof viewerCommand] : type);
  for (const input of viewRequest.options) {
    const type = input.shape.type.value;
    if (type === 'delete') continue;
    registerNativeAction(registry, { id: nameFor(type), input, description: 'View workspace action: ' + type,
      risk: ['get', 'list', 'resolve'].includes(type) ? 'read' : 'local-reversible', apply: (request) => { if (request.type !== 'delete') return handleView(ports, request); } });
  }
  const remove = z.strictObject({ id: z.uuid(), revision: z.number().int().positive() });
  registerAction(registry, { id: 'view.delete', description: 'Move a saved view or pinned custom page to Trash.',
    input: remove, risk: 'local-reversible',
    apply: (input, caller) => {
      const { view } = ports.store.current(input);
      if (!view.saved) throw new Error('Only saved views can be moved to Trash.');
      trash.move('view', [view.id], caller);
    } });
  ipcMain.handle(viewChannels.request, (event, raw: unknown) => {
    assertSender({ event });
    const request = viewRequest.parse(raw);
    if (request.type === 'delete') return registry.invoke('view.delete', { id: request.id, revision: request.revision }, userCall());
    return registry.invoke(nameFor(request.type), request, userCall());
  });
}
