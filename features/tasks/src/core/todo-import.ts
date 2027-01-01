import { statusLabels, taskStatuses, taskPriority, type IgnoredImportCell, type Task } from '@difm/contracts';

type Cells = readonly string[];
type Row = { row: number; title: string; notes?: string; due?: string; priority?: string; status?: string; reason?: string; evidence?: string; done: string };
type Skip = { row: number; reason: string };

export type TodoTable = { ignoredCells?: IgnoredImportCell[]; columns: string[]; ignoredColumns: string[]; rows: Row[]; skipped: Skip[] };

const aliases = {
  title: ['title', 'task', 'todo', 'to do', 'name', 'summary'],
  notes: ['notes', 'note', 'description', 'details', 'detail'],
  due: ['due', 'due date', 'duedate', 'deadline', 'date'],
  done: ['done', 'complete', 'completed', 'checked'],
  priority: ['priority'],
  status: ['status', 'state'],
  reason: ['reason', 'why'],
  evidence: ['evidence', 'confirmation', 'proof'],
};
type Column = keyof typeof aliases;

type Source = { kind: 'tracker'; lines: readonly number[] } | { kind: 'chat'; actor?: 'agent' | 'user' };
type Heading = { index: number; label: string; fallback: boolean };

// Newly supported aliases must not shadow a column the importer already understood.
function fallbackColumn(source: Source, name: string) {
  return source.kind === 'tracker' ? name === 'duedate' : name === 'detail' || name === 'state';
}

function identify(header: Cells, source: Source) {
  const columns = new Map<Column, Heading>();
  const ignoredColumns: string[] = [];
  header.forEach((label, index) => {
    const name = normalizeColumn(label);
    const key = (Object.keys(aliases) as Column[]).find((field) => aliases[field].includes(name));
    if (!key) return ignoredColumns.push(label);
    const previous = columns.get(key);
    const fallback = fallbackColumn(source, name);
    if (previous && (!previous.fallback || fallback)) return ignoredColumns.push(label);
    if (previous) ignoredColumns.push(previous.label);
    columns.set(key, { index, label, fallback });
  });
  return { columns, ignoredColumns };
}

// The chat reader retains blank records and embedded line breaks. Its row numbers count records.
function lineCount(cells: Cells) {
  return cells.reduce((count, cell) => count + (cell.match(/\r\n|[\r\n]/gu)?.length ?? 0), 1);
}

function readableText(key: Column, heading: Heading, value: string, source: Source) {
  if (heading.fallback) return key === 'status' ? Boolean(todoStatus(value)) : value.length <= 4_000;
  if (source.kind === 'tracker') return true;
  if (key === 'evidence' && source.actor === 'agent') return false;
  if (key === 'reason' || key === 'evidence') return value.length <= 16_000;
  return true;
}

function cellValue(key: Column, heading: Heading, value: string, source: Source) {
  if (!value) return '';
  if (key === 'priority') return taskPriority.safeParse(value.toLowerCase()).data;
  if (key === 'done') return completion(value) ? value : undefined;
  return readableText(key, heading, value, source) ? value : undefined;
}

function readRecord(cells: Cells, columns: Map<Column, Heading>, source: Source, line: number, ignored: IgnoredImportCell[]) {
  const values: Partial<Record<Column, string>> = {};
  for (const [key, heading] of columns) {
    const value = cells[heading.index]?.trim() ?? '';
    const parsed = cellValue(key, heading, value, source);
    if (parsed === undefined) ignored.push({ line, column: heading.label.trim(), value });
    else values[key] = parsed;
  }
  return { title: '', done: '', ...values };
}

export function todoTable(header: Cells, records: readonly Cells[], source: Source = { kind: 'chat' }): TodoTable {
  const { columns, ignoredColumns } = identify(header, source);
  if (!columns.has('title')) {
    return { columns: [...columns.keys()], ignoredColumns, rows: [],
      skipped: Array.from({ length: records.length + 1 }, (_, i) => ({ row: i + 1, reason: 'Missing title column' })) };
  }
  const ignoredCells: IgnoredImportCell[] = [];
  let next = 1 + lineCount(header);
  const rows = records.map((cells, index) => {
    const line = source.kind === 'tracker' ? source.lines[index]! : next;
    if (source.kind === 'chat') next += lineCount(cells);
    return { row: index + 2, ...readRecord(cells, columns, source, line, ignoredCells) };
  });
  return { columns: [...columns.keys()], ignoredColumns, ignoredCells, rows, skipped: [] };
}

function nextFence(fence: string, marker: string | undefined, line: string) {
  if (!fence) return marker ?? '';
  return marker?.startsWith(fence) && marker === line.trim() ? '' : fence;
}

type Parent = { indent: number; title: string };

function checklistRow(line: string, row: number, parents: Parent[]): Row | undefined {
  const indent = line.search(/\S/u);
  while (parents.length && parents[parents.length - 1]!.indent >= indent) parents.pop();
  const match = /^\s*[-*+]\s+\[([ xX])\](?:\s+(.*))?$/u.exec(line);
  if (!match) return;
  const title = match[2]?.trim() ?? '';
  // To-dos have no parent field. Preserve the path without making parents prerequisites.
  const notes = parents.map((parent) => parent.title).join(' / ');
  if (title) parents.push({ indent, title });
  return { row, title, notes, done: match[1]!.trim() };
}

export function todoChecklist(text: string): TodoTable {
  const rows: Row[] = [];
  const skipped: Skip[] = [];
  const parents: Parent[] = [];
  let fence = '';
  for (const [index, line] of text.split(/\r\n?|\n/u).entries()) {
    if (!line.trim()) continue;
    const marker = /^\s*(`{3,}|~{3,})/u.exec(line)?.[1];
    if (fence || marker) {
      skipped.push({ row: index + 1, reason: 'Code block' });
      fence = nextFence(fence, marker, line);
      continue;
    }
    const row = index + 1;
    const task = checklistRow(line, row, parents);
    if (task) rows.push(task);
    else skipped.push({ row, reason: 'Not a task list item' });
  }
  return { columns: ['title', 'done'], ignoredColumns: [], rows, skipped };
}

const todoStatusAliases: Partial<Record<string, Task['status']>> = {
  'to do': 'new', todo: 'new', open: 'new', complete: 'done', completed: 'done',
};
const normalizeColumn = (value: string) => value.trim().toLowerCase().replace(/[_-]+/gu, ' ').replace(/\s+/gu, ' ');
function todoStatus(text: string) {
  const value = normalizeColumn(text);
  const match = taskStatuses.find((status) => normalizeColumn(status) === value || normalizeColumn(statusLabels[status]) === value);
  return match ?? (Object.hasOwn(todoStatusAliases, value) ? todoStatusAliases[value] : undefined);
}

function completion(text: string) {
  const value = text.toLowerCase();
  if (['x', '✓', '✔', 'yes', 'true', '1', 'done', 'complete', 'completed'].includes(value)) return 'done';
  if (['no', 'false', '0', 'open', 'new', 'todo', 'to do', 'incomplete'].includes(value)) return 'new';
  return undefined;
}

export function mapTodoRow({ title, notes, due, priority, done, status, reason, evidence }: Row) {
  if (!title) return { reason: 'Missing title' } as const;
  const state = status ? todoStatus(status) : completion(done || 'no');
  if (!state) return { reason: 'Unknown status' } as const;
  const fields = { ...(notes && { notes }), ...(due && { 'due-date': due }), ...(priority && { priority }) };
  return { input: { title, fields, status: state, ...(reason && { reason }), ...(evidence && { evidence }) } } as const;
}
