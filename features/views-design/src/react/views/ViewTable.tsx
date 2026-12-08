import type { Formats } from '../types.ts';
import type { HTMLAttributes } from 'react';
import { useState, type ReactNode } from 'react';
import type { CatalogProps } from '@difm/contracts';

type TaskTableWindow = (input: { rowCount: number; taskRows: boolean; editable: boolean; label: string }) => {
  start: number; end: number; virtual: boolean; before: number; after: number; className: string;
  viewportProps: HTMLAttributes<HTMLDivElement>;
};
type Table = CatalogProps<'DataTable'>;
type Cell = Table['rows'][number][number];
type Sort = { column: number; ascending: boolean };

function compareValues(a: Cell | undefined, b: Cell | undefined, locale: string) {
  if (a == null) return b == null ? 0 : 1;
  if (b == null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), locale, { numeric: true });
}

function EditCell({ value, label, onEdit }: { value: Cell | undefined; label: string; onEdit: (value: Cell) => void }) {
  if (typeof value === 'boolean') return <input type="checkbox" aria-label={label} checked={value}
    onChange={(event) => onEdit(event.currentTarget.checked)} />;
  const numeric = typeof value === 'number';
  return <input type={numeric ? 'number' : 'text'} step={numeric ? 'any' : undefined} maxLength={500}
    aria-label={label} defaultValue={value ?? ''} key={String(value ?? '')}
    onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
    onBlur={(event) => {
      const input = event.currentTarget;
      if (input.value === String(value ?? '')) return;
      if (numeric && !input.validity.valid) { input.value = String(value); return; }
      onEdit(input.value === '' ? null : numeric ? input.valueAsNumber : input.value);
      input.value = String(value ?? '');
    }} />;
}

function TableCell({ value, label, onEdit, content, formats }: Omit<Parameters<typeof EditCell>[0], 'onEdit'> & { onEdit?: (value: Cell) => void; content?: ReactNode; formats: Formats }) {
  const { number, t } = formats;
  const display = typeof value === 'number' ? number(value) : typeof value === 'boolean' ? t(value ? 'Yes' : 'No') : value;
  return <td>{onEdit ? <EditCell value={value} label={label} onEdit={onEdit} /> : content ?? (display ?? '—')}</td>;
}

function TableHeader({ columns, sort, setSort, virtual }: { columns: string[]; sort?: Sort; setSort: (sort: Sort) => void; virtual: boolean }) {
  return <thead><tr aria-rowindex={virtual ? 1 : undefined}>{columns.map((column, index) => <th key={index} scope="col"
    aria-sort={sort?.column === index ? (sort.ascending ? 'ascending' : 'descending') : 'none'}>
    <button type="button" onClick={() => setSort({ column: index, ascending: sort?.column !== index || !sort.ascending })}>
      {column}{sort?.column === index && <span aria-hidden="true">{sort.ascending ? ' ↑' : ' ↓'}</span>}
    </button>
  </th>)}</tr></thead>;
}

function TableSpacer({ columns, height }: { columns: number; height: number }) {
  return height > 0 && <tr data-spacer aria-hidden="true"><td colSpan={columns} style={{ height }} /></tr>;
}

export function ViewTable({ title, columns, rows, save, renderCell, containerClassName, taskRows = false, formats, useTaskTableWindow }: Pick<Table, 'title' | 'columns' | 'rows'> & {
  save?: (rows: Table['rows']) => void; renderCell?: (row: number, column: number) => ReactNode; taskRows?: boolean; containerClassName?: string; formats: Formats; useTaskTableWindow: TaskTableWindow;
}) {
  const { t, locale, number } = formats;
  const [sort, setSort] = useState<Sort>();
  const order = rows.map((_, index) => index);
  if (sort) order.sort((a, b) => (sort.ascending ? 1 : -1) * compareValues(rows[a]?.[sort.column], rows[b]?.[sort.column], locale));
  const edit = (row: number, column: number, value: Cell) => {
    const next = rows.map((items) => [...items]);
    const cells = next[row]!;
    while (cells.length <= column) cells.push(null);
    cells[column] = value;
    save?.(next);
  };
  const { start, end, virtual, before, after, className, viewportProps } = useTaskTableWindow({
    rowCount: rows.length, taskRows, editable: Boolean(save), label: title ?? t('Task results'),
  });
  return <div className={containerClassName ? `${className} ${containerClassName}` : className} {...viewportProps}>
    <table aria-rowcount={virtual ? rows.length + 1 : undefined}>
    {title && <caption>{title}</caption>}
    <TableHeader columns={columns} sort={sort} setSort={setSort} virtual={virtual} />
    <tbody>
      <TableSpacer columns={columns.length} height={before} />
      {order.slice(start, end).map((row, position) => <tr key={row} aria-rowindex={virtual ? start + position + 2 : undefined}>{columns.map((column, index) =>
        <TableCell formats={formats} key={index} content={renderCell?.(row, index)} label={t('{v1}, row {v2}', { v1: column, v2: number(row + 1) })} value={rows[row]?.[index]}
          onEdit={save ? (value) => edit(row, index, value) : undefined} />)}</tr>)}
      <TableSpacer columns={columns.length} height={after} />
      {taskRows && rows.length === 0 && <tr><td colSpan={columns.length}><span role="status">{t('No tasks match this view')}</span></td></tr>}
    </tbody>
  </table></div>;
}
