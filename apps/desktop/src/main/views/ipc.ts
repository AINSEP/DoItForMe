import type { IpcMain, IpcMainInvokeEvent, Shell } from 'electron';
import { z } from 'zod';
import { recordValues } from '../../contracts/records.ts';
import type { RecordsService } from '../records/store.ts';
import { publicViewLink, viewAction } from '../../contracts/view-catalog.ts';
import { draftOf, viewChannels, viewRequest, type ViewRequest } from '../../contracts/views.ts';
import { viewArguments } from './arguments.ts';
import { setViewParams } from './commands.ts';
import type { bindViewResolution } from './resolve.ts';
import type { ContributionCatalog } from './contribution-catalog.ts';
import type { TemplateService } from './templates.ts';
import type { bindWidgets } from './widgets.ts';
import { updateLiteralSlot, type ViewStore } from './store.ts';

const completed = { complete: true } as const;
type RecordWrite = Extract<ViewRequest, { type: 'recordWrite' }>;

function writeRecord({ store, records }: Ports, input: RecordWrite) {
  const { view } = store.current(input);
  const node = view.spec.nodes.find(({ id }) => id === input.node);
  if (node?.component !== 'Collection') throw new Error('This component cannot edit a collection.');
  records.write(z.uuid().parse(node.props['collection']), input.mutation);
  return completed;
}

type Action = Extract<ViewRequest, { type: 'action' }>;
type Ports = { records: RecordsService; store: ViewStore; catalog: ContributionCatalog; templates: TemplateService; widgets: ReturnType<typeof bindWidgets>; resolve: ReturnType<typeof bindViewResolution>; shell: Pick<Shell, 'openExternal'> };

async function runViewAction({ store, shell, records }: Ports, input: Action) {
  const { view } = store.current(input);
  const node = view.spec.nodes.find(({ id }) => id === input.node);
  const action = viewAction.parse(node?.props[input.slot]);
  const args = viewArguments(action.args, view.params, input.values);
  if (action.command === 'link.open') {
    const { url } = z.strictObject({ url: publicViewLink }).parse(args);
    await shell.openExternal(new URL(url).href);
  } else if (action.command === 'record.create') {
    const { collection, ...values } = args;
    records.write(z.uuid().parse(collection), { operation: 'create', values: recordValues.parse(Object.fromEntries(Object.entries(values).filter(([, value]) => value !== ''))) });
  } else setViewParams(store, view, args);
  return completed;
}

function handleView(ports: Ports, input: ViewRequest) {
  const { store } = ports;
  switch (input.type) {
    case 'list': return store.list(input);
    case 'get': return store.get(input).view;
    case 'create': return store.create({ draft: input.draft, saved: true });
    case 'edit': return store.edit(input, input.draft);
    case 'save': return store.mark(input);
    case 'pin': return store.mark(input, input.pinned);
    case 'undo': return store.undo(input);
    default: return managePage(ports, input);
  }
}

function managePage(ports: Ports, input: Exclude<ViewRequest, { type: 'list' | 'get' | 'create' | 'edit' | 'save' | 'pin' | 'undo' }>) {
  const { store } = ports;
  switch (input.type) {
    case 'rename': {
      const draft = draftOf(store.current(input).view);
      return store.edit(input, { ...draft, spec: { ...draft.spec, title: input.title } });
    }
    case 'duplicate': return store.duplicate(input);
    case 'trash': return store.trash(input, input.trashed);
    case 'reorder': return store.reorder(input, input.direction);
    default: return useContribution(ports, input);
  }
}

function useContribution(ports: Ports, input: Exclude<Parameters<typeof managePage>[1], { type: 'rename' | 'duplicate' | 'trash' | 'reorder' }>) {
  const { catalog, templates } = ports;
  switch (input.type) {
    case 'templateSearch': return catalog.search(input);
    case 'widgetSearch': return catalog.widgets(input);
    case 'pluginPages': return catalog.panels();
    case 'templateReview': return templates.review(input.contribution);
    case 'templateInstall': return templates.install(input.token);
    case 'templateUpgrade': return templates.upgrade(input);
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

export function registerViewsIpc({ ipcMain, assertSender, ...ports }: Ports & {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  ipcMain.handle(viewChannels.request, async (event, raw: unknown) => {
    assertSender({ event });
    await ports.catalog.ready;
    return handleView(ports, viewRequest.parse(raw));
  });
}
