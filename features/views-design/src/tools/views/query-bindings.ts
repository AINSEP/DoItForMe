import { CommandRefusal } from '@difm/commands';
import { collectionQuery, componentSlots, taskRecord, viewArguments, viewTaskQuery, type ViewBinding, type ViewDraft } from '@difm/contracts';
import { z } from 'zod';
import { bindingPath, checkCollectionSource } from '../../adapters/views/resolve.ts';
import type { ViewRecords } from '../../core/ports.ts';
import { selectViewData } from '../../core/views/arguments.ts';

type Query = Extract<ViewBinding['source'], { kind: 'query' }>;
const noArgs = z.strictObject({});
const sampleId = '00000000-0000-4000-8000-000000000001';
const sampleDate = '2030-05-12';

function exampleResult(source: Query, args: ViewDraft['params'], draftParams: ViewDraft['params'], records: ViewRecords, path: NonNullable<ViewBinding['select']>) {
  if (source.command === 'view.params') {
    noArgs.parse(args);
    return draftParams;
  }
  if (source.command === 'calendar.today') {
    noArgs.parse(args);
    return { date: sampleDate, rows: [['Event', '09:00', '10:00', 'Location']] };
  }
  if (source.command === 'record.query') {
    const query = collectionQuery.parse(args);
    records.query({ ...query, limit: 1 });
    const schema = records.get(query.collection);
    const samples = { text: 'Value', date: sampleDate, number: 1, boolean: true };
    const values = Object.fromEntries(schema.fields.map(({ id, type, options }) =>
      [id, type === 'status' ? options?.[0] : samples[type]]));
    if (query.format === 'table') return [(query.fields ?? Object.keys(values).slice(0, 20)).map((id) => values[id])];
    const row = { id: sampleId, revision: 1, values, canUndo: false };
    return { schema, rows: [row], deleted: [{ ...row, values: null }], more: false };
  }
  return exampleTasks(args, path);
}

function exampleTasks(args: ViewDraft['params'], path: NonNullable<ViewBinding['select']>) {
  const query = viewTaskQuery.parse(args);
  if (query.format === 'table') return { rows: [(query.fields ?? ['title', 'due-date']).map((field) => field === 'due-date' ? sampleDate : 'Value')], total: 1, more: false };
  // Installed task types define their own field keys. Only the string value shape is stable here.
  const field = path[0] === 0 && path[1] === 'fields' && typeof path[2] === 'string' ? path[2] : undefined;
  const fields = field ? { [field]: field === 'due-date' ? sampleDate : 'Value' } : {};
  const task = taskRecord.parse({ id: sampleId, title: 'Task', typeId: 'to-do', status: 'new',
    createdAt: '2030-05-12T00:00:00Z', updatedAt: '2030-05-12T00:00:00Z', fields, reason: 'Reason', evidence: 'Evidence',
    sourceUrl: 'https://example.com', browserAccess: 'read-only', waitsFor: [{ id: sampleId, title: 'Task', status: 'new' }] });
  return [task];
}

function samplePath(path: NonNullable<ViewBinding['select']>) {
  // Samples represent the shape of each row. A valid row index can be absent in a particular result.
  const row = /^(0|[1-9]\d*)$/u.test(String(path[0])) ? 0 : ['rows', 'deleted'].includes(String(path[0])) ? 1 : -1;
  return path.map((part, index) => index === row && /^(0|[1-9]\d*)$/u.test(String(part)) ? 0 : part);
}

function checkQuery(records: ViewRecords, node: ViewDraft['spec']['nodes'][number], binding: ViewBinding & { source: Query }, params: ViewDraft['params']) {
  const { source, select, slot } = binding;
  try {
    checkCollectionSource(node, slot, source);
    const args = viewArguments(source.args, params);
    const path = bindingPath(source, args, select) ?? [];
    const resultPath = source.command === 'view.params' ? path : samplePath(path);
    const result = exampleResult(source, args, params, records, resultPath);
    const value = selectViewData(result, resultPath);
    const schema = componentSlots(node.component)[slot];
    if (schema && !schema.safeParse(value).success) throw new Error('Select a result compatible with this slot.');
  } catch (error) {
    const details = error instanceof z.ZodError ? z.prettifyError(error) : error instanceof Error ? error.message : 'Check the arguments and select path.';
    throw new CommandRefusal('INPUT', `Fix the ${source.command} binding for ${node.id}.${slot} (select ${JSON.stringify(select ?? [])}): ${details}`);
  }
}

export function checkPageQueries(records: ViewRecords, draft: ViewDraft, previous?: ViewDraft) {
  for (const binding of draft.bindings) {
    if (binding.source.kind !== 'query') continue;
    const node = draft.spec.nodes.find(({ id }) => id === binding.node);
    if (!node) continue;
    const oldNode = previous?.spec.nodes.find(({ id }) => id === binding.node);
    const oldBinding = previous?.bindings.find(({ node, slot }) => node === binding.node && slot === binding.slot);
    if (previous && JSON.stringify([oldNode, oldBinding, previous.params]) === JSON.stringify([node, binding, draft.params])) continue;
    checkQuery(records, node, { ...binding, source: binding.source }, draft.params);
  }
}
