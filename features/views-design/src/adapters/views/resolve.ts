import { z } from 'zod';
import { collectionQuery } from '@difm/contracts';
import type { ConnectorReader, ViewRecords } from '../../core/ports.ts';
import { redactSecrets } from '@difm/contracts';
import { componentSlots } from '@difm/contracts';
import { lookupBinding, type ViewBinding, type ViewDraft, type ViewRequest } from '@difm/contracts';
import { selectViewData } from '../../core/views/arguments.ts';
import { viewArguments } from '@difm/contracts';
import type { bindWidgets } from './widgets.ts';
import type { ViewStore } from './store.ts';

type Args = ViewDraft['params'];
type Source = Exclude<ViewBinding['source'], { kind: 'literal' }>;
type Ports = { records: ViewRecords; widgets?: ReturnType<typeof bindWidgets>; store: ViewStore; readConnector: ConnectorReader; calendarToday: () => Promise<unknown>; queryTasks: (args: unknown, timeZone?: string, reader?: Reader) => unknown };
type Reader = 'user' | 'agent';
type Read = Extract<ViewRequest, { type: 'resolve' }>;

function readSource({ queryTasks, calendarToday, readConnector, records }: Ports, source: Source, args: Args, params: Args, { timeZone, reader }: { timeZone?: string; reader: Reader }) {
  if (source.kind === 'query') {
    if (source.command === 'view.params') return params;
    if (source.command === 'calendar.today') { z.strictObject({}).parse(args); return calendarToday(); }
    if (source.command === 'record.query') return records.query(collectionQuery.parse(args));
    return queryTasks(args, timeZone, reader);
  }
  const signal = AbortSignal.timeout(30_000);
  return readConnector(source, args, signal);
}

function readSlot(ports: Ports, input: Read) {
  const { view } = ports.store.current(input);
  const node = view.spec.nodes.find(({ id }) => id === input.node);
  const binding = lookupBinding(view.bindings, input.node, input.slot);
  if (!node || !binding || binding.source.kind === 'literal') throw new Error('This slot has no live binding.');
  checkCollectionSource(node, input.slot, binding.source);
  const schema = node.component === 'Widget' ? widgetSlot(ports, node, input.slot) : componentSlots(node.component)[input.slot];
  if (!schema) throw new Error('This binding is unavailable.');
  return { binding, schema, params: view.params };
}

export function checkCollectionSource(node: ViewDraft['spec']['nodes'][number], slot: string, source: Source) {
  if (node.component === 'Collection' && slot === 'data' &&
    (source.kind !== 'query' || source.command !== 'record.query' ||
      source.args?.['collection'] !== node.props['collection'])) {
    throw new Error('Bind the collection view to its own Records query.');
  }
}
 
function widgetSlot(ports: Ports, node: ViewDraft['spec']['nodes'][number], slot: string) {
  const accepts = ports.widgets?.binding(node, slot);
  return accepts ? z.json().refine(accepts) : undefined;
}

export function bindingPath(source: Source, args: Args, path: ViewBinding['select']) {
  // Older table bindings read the rows directly or used numeric array paths.
  if (source.kind === 'query' && source.command === 'tasks.list' && args['format'] === 'table'
    && (!path?.length || typeof path[0] === 'number')) return ['rows', ...(path ?? [])];
  return path;
}

export function bindViewResolution(ports: Ports) {
  const pending = new Map<string, Promise<unknown>>();
  return async (input: Read, reader: Reader = 'user') => {
    const { binding, schema, params } = readSlot(ports, input);
    const { source } = binding;
    if (source.kind === 'literal') throw new Error('Expected a live binding.');
    const args = viewArguments(source.args, params);
    const key = JSON.stringify([input.id, input.revision, source.kind, source.kind === 'query' ? source.command : [source.target, source.id, source.tool], args, input.timeZone, reader]);
    let work = pending.get(key);
    if (!work) {
      work = Promise.resolve().then(() => readSource(ports, source, args, params, { timeZone: input.timeZone, reader })).finally(() => { pending.delete(key); });
      pending.set(key, work);
    }
    try {
      const selected = selectViewData(await work, bindingPath(source, args, binding.select));
      readSlot(ports, input);
      const value = schema.safeParse(selected);
      if (!value.success) throw new Error('The binding result does not match this component slot.');
      return { value: z.json().parse(value.data) };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The view could not refresh.';
      throw new Error(redactSecrets({ input: message }).slice(0, 300));
    }
  };
}
