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

function identify(header: Cells) {
  const columns = new Map<Column, number>();
  const ignoredColumns: string[] = [];
  header.forEach((label, index) => {
    const name = label.trim().toLowerCase().replace(/[\s_-]+/gu, ' ');
    const key = (Object.keys(aliases) as Column[]).find((field) => aliases[field].includes(name));
    if (key && !columns.has(key)) columns.set(key, index);
    else ignoredColumns.push(label);
  });
  return { columns, ignoredColumns };
}

function lineCount(cells: Cells) {
  return cells.reduce((count, cell) => count + (cell.match(/\r\n|[\r\n]/gu)?.length ?? 0), 1);
}

function readPriority(value: string, ignore: () => void) {
  if (!value) return '';
  const priority = taskPriority.safeParse(value.toLowerCase());
  if (priority.success) return priority.data;
  ignore();
  return '';
}

export function todoTable(header: Cells, records: readonly Cells[], lines?: readonly number[]): TodoTable {
  const { columns, ignoredColumns } = identify(header);
  if (!columns.has('title')) {
    return { columns: [...columns.keys()], ignoredColumns, rows: [],
      skipped: Array.from({ length: records.length + 1 }, (_, i) => ({ row: i + 1, reason: 'Missing title column' })) };
  }
  const ignoredCells: IgnoredImportCell[] = [];
  let next = 1 + lineCount(header);
  const rows = records.map((cells, index) => {
    const line = lines?.[index] ?? next;
    next = line + lineCount(cells);
    const read = (field: Column) => cells[columns.get(field) ?? -1]?.trim() ?? '';
    const ignore = (field: Column) => {
      const column = header[columns.get(field)!]!.trim();
      ignoredCells.push({ line, column, value: read(field) });
    };
    return { row: index + 2, title: read('title'), notes: read('notes'), due: read('due'),
      status: read('status'), reason: read('reason'), evidence: read('evidence'),
      done: readDone(read('done'), () => ignore('done')), priority: readPriority(read('priority'), () => ignore('priority')) };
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

function readDone(value: string, ignore: () => void) {
  if (!value || completion(value)) return value;
  ignore();
  return '';
}

export function mapTodoRow({ title, notes, due, priority, done, status, reason, evidence }: Row) {
  if (!title) return { reason: 'Missing title' } as const;
  const state = status ? todoStatus(status) : completion(done || 'no');
  if (!state) return { reason: 'Unknown status' } as const;
  const fields = { ...(notes && { notes }), ...(due && { 'due-date': due }), ...(priority && { priority }) };
  return { input: { title, fields, status: state, ...(reason && { reason }), ...(evidence && { evidence }) } } as const;
}
