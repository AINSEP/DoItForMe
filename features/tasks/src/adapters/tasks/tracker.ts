import { ToolInputError } from '@jini-ai/core';
import { catalogTaskCopy } from '../../core/failure-copy.ts';
import type { TaskService } from './service.ts';
import type { TaskPlugins, TaskPluginCall, TrackerContribution } from '../../core/ports.ts';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { parse, type InfoRecord } from 'csv-parse/sync';
import { maxTrackerBytes, maxTrackerRows, statusLabels, taskStatuses, todoTypeId, trackerSource, trackerTask,
  type TrackerPreview, type TrackerSource, type TrackerTask } from '@difm/contracts';
import type { Task } from '@difm/contracts';


type Tracker = TrackerContribution & { builtin?: 'todo' };
type Identity = { title: string; fields?: Task['fields'] };
const parsed = z.object({ rows: z.array(z.unknown()).max(maxTrackerRows), ignored: z.number().int().nonnegative() });
export const todoTracker: Tracker = { typeId: todoTypeId, server: 'desktop-core', tool: 'todoCsv', identityFields: ['title'], builtin: 'todo' };

function identity({ item, config }: { item: Identity; config: Tracker }) {
  const normalized = (value: string | undefined) => (value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  const field = (key?: string) => key === 'title' ? normalized(item.title) : key ? normalized(item.fields?.[key]) : '';
  const parts = config.identityFields.map(field);
  return { key: parts.every(Boolean) ? JSON.stringify(parts) : normalized(item.title),
    scope: field(config.scopeField), reference: field(config.referenceField) };
}

function classifyTrackerRows({ rows, existing, config }: { rows: readonly TrackerTask[]; existing: readonly Task[]; config: Tracker }) {
  const known = existing.map((item) => identity({ item, config }));
  return rows.map((row) => {
    const next = identity({ item: row.input, config });
    const duplicate = known.some(({ key, scope, reference }) => {
      if (next.reference && reference && next.scope === scope) return reference === next.reference;
      return key === next.key;
    });
    if (!duplicate) known.push(next);
    return { ...row, duplicate };
  });
}

function readTrackerRows(value: unknown, typeId: string) {
  const { rows, ignored } = parsed.parse(value);
  const validated = rows.flatMap((item) => {
    const result = trackerTask.safeParse(item);
    return result.success && result.data.input.typeId === typeId ? [result.data] : [];
  });
  if (!validated.length) throw new Error('The tracker did not contain any importable rows.');
  return { rows: validated, ignored: ignored + rows.length - validated.length };
}

const todoColumns = {
  title: ['title', 'task', 'todo', 'to do', 'name', 'summary'],
  notes: ['notes', 'note', 'description', 'details', 'detail'],
  due: ['due', 'due date', 'deadline', 'date'],
  status: ['status', 'state'],
  reason: ['reason', 'why'],
  evidence: ['evidence', 'confirmation', 'proof'],
} as const;
const todoStatusAliases: Partial<Record<string, Task['status']>> = {
  'to do': 'new', todo: 'new', open: 'new', complete: 'done', completed: 'done',
};
const normalizeColumn = (value: string) => value.trim().toLowerCase().replace(/[_-]+/gu, ' ').replace(/\s+/gu, ' ');
const isDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

function todoStatus(text: string) {
  const value = normalizeColumn(text);
  const match = taskStatuses.find((status) => normalizeColumn(status) === value || normalizeColumn(statusLabels[status]) === value);
  return match ?? (Object.hasOwn(todoStatusAliases, value) ? todoStatusAliases[value] : undefined);
}

type SourceRow = { record: readonly string[]; line: number };
const lineBreak = /\r\n|\r|\n/u;

function markdownTableRows(markdown: string) {
  const rows: SourceRow[] = [];
  for (const [offset, line] of markdown.split(lineBreak).entries()) {
    if (!line.includes('|')) {
      if (rows.length) break;
      continue;
    }
    const record = line.trim().replace(/^\|/u, '').replace(/(?<!\\)\|$/u, '').split(/(?<!\\)\|/u)
      .map((cell) => cell.replaceAll('\\|', '|').trim());
    rows.push({ record, line: offset + 1 });
  }

  const [header, delimiter] = rows;
  if (header && delimiter && delimiter.record.length === header.record.length
    && delimiter.record.every((cell) => /^:?-+:?$/u.test(cell))) {
    rows.splice(1, 1);
  }
  return rows;
}

type TodoColumns = Map<keyof typeof todoColumns, number>;

function todoColumnIndex({ headings }: { headings: readonly string[] }) {
  const known = new Map<string, keyof typeof todoColumns>();
  const aliases: Record<keyof typeof todoColumns, readonly string[]> = todoColumns;
  for (const key of Object.keys(aliases) as (keyof typeof todoColumns)[]) {
    for (const alias of aliases[key]) known.set(alias, key);
  }
  const columns: TodoColumns = new Map();
  const unknownColumns: string[] = [];
  headings.forEach((heading, index) => {
    const name = normalizeColumn(heading);
    const key = known.get(name);
    if (key && !columns.has(key)) columns.set(key, index);
    else if (name) unknownColumns.push(heading.trim());
  });
  return { columns, unknownColumns };
}

const todoLimits = { title: 120, field: 4_000, text: 16_000 } as const;

function withinLimit({ value, limit, label, line }: { value: string; limit: number; label: string; line: number }) {
  if (value.length > limit) {
    throw new ToolInputError({ message: `Line ${line}: ${label} is longer than ${limit} characters. Shorten it and import again.` });
  }
  return value;
}

function todoFields({ notes, due, line }: { notes: string; due: string; line: number }) {
  const fields: Task['fields'] = {};
  if (notes) fields.notes = withinLimit({ value: notes, limit: todoLimits.field, label: 'notes', line });
  if (due && !isDate(due)) fields['due-date'] = withinLimit({ value: due, limit: todoLimits.field, label: 'due', line });
  return fields;
}

function todoStatusValue({ statusText, line }: { statusText: string; line: number }) {
  if (!statusText) return undefined;
  const status = todoStatus(statusText);
  if (!status) throw Object.assign(new ToolInputError({ message: `Line ${line}: unknown status "${statusText}". Use one of: ${taskStatuses.map((value) => value === 'new' ? 'To do' : statusLabels[value]).join(', ')}.` }),
    { code: 'TRACKER_UNKNOWN_STATUS' });
  return status;
}

function optionalText({ value, label, line }: { value: string; label: string; line: number }) {
  return value ? withinLimit({ value, limit: todoLimits.text, label, line }) : undefined;
}

function requireStatusContext({ status, reason, evidence, line }: {
  status?: Task['status']; reason?: string; evidence?: string; line: number;
}) {
  if (status === 'skipped' && !reason) {
    throw new ToolInputError({ message: `Line ${line}: give a reason for skipping, or import the row without a status.` });
  }
  if (status === 'submitted' && !evidence) {
    throw new ToolInputError({ message: `Line ${line}: provide confirmation evidence for submission, or import the row without a status.` });
  }
}

function todoInput({ title, notes, due, statusText, reasonText, evidenceText, line }: {
  title: string; notes: string; due: string; statusText: string; reasonText: string; evidenceText: string; line: number;
}): TrackerTask['input'] {
  const status = todoStatusValue({ statusText, line });
  const reason = optionalText({ value: reasonText, label: 'reason', line });
  const evidence = optionalText({ value: evidenceText, label: 'evidence', line });
  requireStatusContext({ status, reason, evidence, line });
  const fields = todoFields({ notes, due, line });
  return { typeId: todoTypeId, title: withinLimit({ value: title, limit: todoLimits.title, label: 'title', line }), ...(status ? { status } : {}),
    ...(reason ? { reason } : {}), ...(evidence ? { evidence } : {}),
    ...(due && isDate(due) ? { due } : {}), ...(Object.keys(fields).length ? { fields } : {}) };
}

function todoRow({ record, line, columns }: { record: readonly string[]; line: number; columns: TodoColumns }): TrackerTask {
  const cell = (key: keyof typeof todoColumns) => {
    const index = columns.get(key);
    return index === undefined ? '' : (record[index] ?? '').trim();
  };
  const statusText = cell('status');
  const input = todoInput({ title: cell('title'), notes: cell('notes'), due: cell('due'), statusText,
    reasonText: cell('reason'), evidenceText: cell('evidence'), line });
  return { line, input, trackerStatus: statusText.slice(0, 15_900) };
}

/** To-do import: the header row names title, notes, due, status, reason and evidence. Other columns are reported, not imported. */
export function parseTodoTracker({ rows }: { rows: readonly (readonly string[])[] }): { rows: TrackerTask[]; ignored: number; unknownColumns: string[] } {
  return parseTodoRows(rows.map((record, offset) => ({ record, line: offset + 1 })));
}

function parseTodoRows([header, ...records]: readonly SourceRow[]) {
  const { columns, unknownColumns } = todoColumnIndex({ headings: header?.record ?? [] });
  const title = columns.get('title');
  if (title === undefined) throw new ToolInputError({ message: 'To-do import needs a title column. Use a header row with title, notes, due and status.' });
  const imported: TrackerTask[] = [];
  let ignored = 0;
  records.forEach(({ record, line }) => {
    if (!(record[title] ?? '').trim()) { ignored++; return; }
    imported.push(todoRow({ record, line, columns }));
  });
  return { rows: imported, ignored, unknownColumns };
}

function todoTrackerValue({ args, csvRows }: ReturnType<typeof trackerArgs>) {
  return parseTodoRows(csvRows ?? markdownTableRows(args.markdown ?? ''));
}

function csvSourceRows(csv: string): SourceRow[] {
  const bytes = Buffer.from(csv);
  // The sync overload types plain records even when info mode wraps them.
  const records = parse(bytes, {
    bom: true, info: true, skip_empty_lines: true, relax_column_count: true,
  }) as unknown as { record: string[]; info: InfoRecord }[];
  let offset = 0;
  let line = 1;
  return records.map(({ record, info }) => {
    // Each byte span includes any skipped blank lines before the record.
    const span = bytes.toString('utf8', offset, info.bytes);
    const skipped = /^(?:\uFEFF)?(?:\r\n|\r|\n)*/u.exec(span)?.[0] ?? '';
    const start = line + skipped.split(lineBreak).length - 1;
    line += span.split(lineBreak).length - 1;
    offset = info.bytes;
    return { record, line: start };
  });
}

export function bindTrackerImport({ tasks, packages, call }: { tasks: TaskService; packages: TaskPlugins; call: TaskPluginCall }) {
  const controller = new AbortController();
  const available = ({ typeId, pluginId }: { typeId: string; pluginId: string }) => {
    if (typeId === todoTypeId) return todoTracker;
    // Built-in task types can have no installed plugin.
    const plugin = packages.list().find(({ id }) => id === pluginId);
    const config = plugin?.contributions?.tracker;
    if (plugin?.bundled && plugin.enabled && config?.typeId === typeId) return config;
  };
  const requireTracker = (typeId: string) => {
    const { pluginId } = tasks.types.requireEnabled({ id: typeId });
    const config = available({ typeId, pluginId });
    if (!config) throw new Error('Enable the tracker import plugin.');
    return { pluginId, config };
  };
  const stage = bindTrackerStage({ tasks, requireTracker });
  return { available, stop: () => { controller.abort(); stage.clear(); },
    preview: bindPreview({ tasks, call, controller, requireTracker, stage }), review: stage.review, confirm: stage.confirm };
}

type RequireTracker = (typeId: string) => { pluginId: string; config: Tracker };
function bindTrackerStage({ tasks, requireTracker }: { tasks: TaskService; requireTracker: RequireTracker }) {
  const pending = new Map<string, { token: string; typeId: string; config: Tracker; expiresAt: number; rows: TrackerTask[]; tracked: number; ignored: number; unknownColumns: string[] }>();
  const current = ({ token, scope }: { token: string; scope: string }) => {
    const staged = pending.get(scope);
    if (!staged || staged.token !== token || staged.expiresAt <= Date.now()) throw new Error('Preview your tracker before importing.');
    const { config } = requireTracker(staged.typeId);
    if (JSON.stringify(config) !== JSON.stringify(staged.config)) throw new Error('The tracker configuration changed. Preview it again.');
    const rows = classifyTrackerRows({ rows: staged.rows, existing: tasks.list({ typeId: staged.typeId }), config });
    return { staged, rows };
  };
  return {
    clear: () => pending.clear(),
    replace: (scope: string) => pending.delete(scope),
    save: (scope: string, staged: Omit<NonNullable<ReturnType<typeof pending.get>>, 'expiresAt'>) => {
      for (const [key, entry] of pending) if (entry.expiresAt <= Date.now()) pending.delete(key);
      pending.set(scope, { ...staged, expiresAt: Date.now() + 10 * 60_000 });
    },
    review: (input: Parameters<typeof current>[0]) => {
      const { staged, rows } = current(input);
      return {
        revision: createHash('sha256').update(JSON.stringify(rows)).digest('hex'),
        rows: rows.filter(({ duplicate }) => !duplicate).map(({ input, line, trackerStatus }) => ({ line, ...input, trackerStatus })),
        ignored: staged.ignored, unknownColumns: staged.unknownColumns,
      };
    },
    confirm: (input: Parameters<typeof current>[0]) => {
      const { staged, rows } = current(input);
      const upcoming = rows.filter(({ duplicate }) => !duplicate);
      const imported = tasks.importTrackerRows({ rows: upcoming });
      pending.delete(input.scope);
      // Rows already tracked at preview time are not staged, so their count has to travel with the preview.
      return { imported, duplicates: staged.tracked + rows.length - imported };
    },
  };
}
function trackerArgs(source: TrackerSource) {
  const content = 'csv' in source ? source.csv : source.markdown;
  if (!content.trim() || Buffer.byteLength(content, 'utf8') > maxTrackerBytes) {
    throw new Error('Choose a Markdown or CSV tracker up to 1 MiB.');
  }
  if (!('csv' in source)) return { args: { markdown: source.markdown } };
  let csvRows: SourceRow[];
  try {
    csvRows = csvSourceRows(source.csv);
  } catch (cause) {
    throw new Error(catalogTaskCopy('csv'), { cause });
  }
  if (csvRows.length > maxTrackerRows + 1) throw new Error('Choose a CSV tracker with up to 500 rows.');
  return { args: { csvRows: csvRows.map(({ record }) => record) }, csvRows };
}

function bindPreview({ tasks, call, controller, requireTracker, stage }: {
  tasks: TaskService; call: TaskPluginCall; controller: AbortController; requireTracker: RequireTracker; stage: ReturnType<typeof bindTrackerStage>;
}) {
  const requests = new Map<string, string>();
  return async ({ typeId, source, scope, signal }: { typeId: string; source: TrackerSource; scope: string; signal?: AbortSignal }): Promise<TrackerPreview> => {
    stage.replace(scope);
    const request = randomUUID();
    requests.set(scope, request);
    const active = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    try {
      const input = trackerArgs(source);
      const { pluginId: id, config } = requireTracker(typeId);
      const local = config.builtin ? todoTrackerValue(input) : undefined;
      const value = local ?? await call({ id, server: config.server, tool: config.tool, args: input.args, signal: active, maxResultChars: 3_000_000 });
      active.throwIfAborted();
      if (requests.get(scope) !== request) throw new Error('The tracker preview was replaced.');
      if (JSON.stringify(requireTracker(typeId).config) !== JSON.stringify(config)) throw new Error('The tracker configuration changed. Preview it again.');
      const { rows, ignored } = readTrackerRows(value, typeId);
      const token = randomUUID();
      const unknownColumns = local?.unknownColumns ?? [];
      const classified = classifyTrackerRows({ rows, existing: tasks.list({ typeId }), config });
      const preview = { token, ignored, ...(unknownColumns.length ? { unknownColumns } : {}),
        rows: classified.map(({ input, trackerStatus, line, duplicate }) => ({
          line, trackerStatus, duplicate, title: input.title, status: input.status ?? 'new' as const,
        })) };
      const fresh = classified.filter(({ duplicate }) => !duplicate);
      stage.save(scope, { token, typeId, config, rows: fresh, tracked: classified.length - fresh.length, ignored, unknownColumns });
      return preview;
    } finally {
      if (requests.get(scope) === request) requests.delete(scope);
    }
  };
}
