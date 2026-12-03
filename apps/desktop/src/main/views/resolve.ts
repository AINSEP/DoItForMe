import { z } from 'zod';
import { collectionQuery } from '../../contracts/records.ts';
import type { RecordsService } from '../records/store.ts';
import { redactSecrets } from '@jini-ai/core';
import { componentSlots } from '../../contracts/view-catalog.ts';
import { lookupBinding, type ViewBinding, type ViewDraft, type ViewRequest } from '../../contracts/views.ts';
import { taskListInput } from '../../contracts/tasks.ts';
import { mcpLimits } from '../external-mcp-connection.ts';
import type { ExternalMcp } from '../external-mcp.ts';
import { taskReadAllowed } from '../task-runner-external.ts';
import type { bindPluginToolRead } from '../plugins/invoke-tool.ts';
import type { TaskService } from '../tasks/service.ts';
import { selectViewData, viewArguments } from './arguments.ts';
import type { bindWidgets } from './widgets.ts';
import type { ViewStore } from './store.ts';

type Args = ViewDraft['params'];
type Connector = Extract<ViewBinding['source'], { kind: 'connector' }>;
type Source = Exclude<ViewBinding['source'], { kind: 'literal' }>;
type Ports = { records: RecordsService; widgets?: ReturnType<typeof bindWidgets>; store: ViewStore; tasks: TaskService; mcp: ExternalMcp; pluginRead: ReturnType<typeof bindPluginToolRead> };
type Read = Extract<ViewRequest, { type: 'resolve' }>;

export function grantedRead(mcp: ExternalMcp, { id, tool }: Connector) {
  const connection = mcp.lookup({ id });
  const descriptor = connection?.tools.find(({ name }) => name === tool);
  if (!connection || !descriptor || !taskReadAllowed({ connection, tool: descriptor })) {
    throw new Error('Give this explicitly read-only MCP tool a read grant in Integrations.');
  }
  return { connection, descriptor };
}

async function readExternal(mcp: ExternalMcp, source: Connector, args: Args, signal: AbortSignal) {
  await mcp.refreshGrantedRead({ id: source.id, name: source.tool, explicit: true, signal });
  const { connection, descriptor } = grantedRead(mcp, source);
  const result = await connection.session.callTool({ name: source.tool, arguments: args }, { signal }).catch(() => {
    throw new Error('The MCP read is unavailable. Check the connection in Integrations.');
  });
  if (result.isError) throw new Error('The MCP tool could not complete the read.');
  const current = mcp.lookup({ id: source.id });
  if (!current || current.session !== connection.session || current.grantFor(descriptor) !== 'read') {
    throw new Error('The MCP tool grant changed during refresh.');
  }
  const data = result.structuredContent ?? result.content;
  if (Buffer.byteLength(JSON.stringify(data)) > mcpLimits.maxResultBytes) throw new Error('The MCP result is too large.');
  return data;
}

const taskBindingInput = taskListInput.extend({
  format: z.literal('table').optional(),
  fields: z.array(z.enum(['title', 'due-date', 'status', 'priority', 'typeId'])).min(1).max(5).optional(),
});

function listBoundTasks(tasks: TaskService, args: Args, timeZone?: string) {
  const { format, fields = ['title', 'due-date'], ...filter } = taskBindingInput.parse(args);
  if (filter.typeId) tasks.types.requireEnabled({ id: filter.typeId });
  const enabled = new Set(tasks.types.list().filter(({ enabled }) => enabled).map(({ id }) => id));
  const rows = tasks.list(format === 'table' ? { ...filter, limit: Math.min(filter.limit ?? 250, 250) } : filter,
    { timeZone, visible: ({ typeId }) => enabled.has(typeId) });
  if (format !== 'table') return rows;
  return rows.map((row) => fields.map((field) => field === 'due-date' || field === 'priority' ? row.fields[field] ?? null : row[field]));
}

function readSource({ tasks, mcp, pluginRead, records }: Ports, source: Source, args: Args, params: Args, timeZone?: string) {
  if (source.kind === 'query') {
    if (source.command === 'view.params') return params;
    if (source.command === 'record.query') return records.query(collectionQuery.parse(args));
    return listBoundTasks(tasks, args, timeZone);
  }
  const signal = AbortSignal.timeout(30_000);
  return source.target === 'plugin' ? pluginRead({ id: source.id, tool: source.tool, arguments: args }, signal)
    : readExternal(mcp, source, args, signal);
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

function checkCollectionSource(node: ViewDraft['spec']['nodes'][number], slot: string, source: Source) {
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

export function bindViewResolution(ports: Ports) {
  const pending = new Map<string, Promise<unknown>>();
  return async (input: Read) => {
    const { binding, schema, params } = readSlot(ports, input);
    const { source } = binding;
    if (source.kind === 'literal') throw new Error('Expected a live binding.');
    const args = viewArguments(source.args, params);
    const key = JSON.stringify([input.id, input.revision, source.kind, source.kind === 'query' ? source.command : [source.target, source.id, source.tool], args, input.timeZone]);
    let work = pending.get(key);
    if (!work) {
      work = Promise.resolve().then(() => readSource(ports, source, args, params, input.timeZone)).finally(() => { pending.delete(key); });
      pending.set(key, work);
    }
    try {
      const selected = selectViewData(await work, binding.select);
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
