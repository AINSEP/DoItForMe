import { useState, type ReactNode } from 'react';
import type { CatalogProps } from '../../contracts/view-catalog.ts';

type Table = CatalogProps<'DataTable'>;
type Cell = Table['rows'][number][number];
type Sort = { column: number; ascending: boolean };

function compareValues(a: Cell | undefined, b: Cell | undefined) {
  if (a == null) return b == null ? 0 : 1;
  if (b == null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true });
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

function TableCell({ value, label, onEdit, content }: Omit<Parameters<typeof EditCell>[0], 'onEdit'> & { onEdit?: (value: Cell) => void; content?: ReactNode }) {
  return <td>{onEdit ? <EditCell value={value} label={label} onEdit={onEdit} /> : content ?? (value == null ? '—' : String(value))}</td>;
}

export function ViewTable({ title, columns, rows, save, renderCell }: Pick<Table, 'title' | 'columns' | 'rows'> & { save?: (rows: Table['rows']) => void; renderCell?: (row: number, column: number) => ReactNode }) {
  const [sort, setSort] = useState<Sort>();
  const order = rows.map((_, index) => index);
  if (sort) order.sort((a, b) => (sort.ascending ? 1 : -1) * compareValues(rows[a]?.[sort.column], rows[b]?.[sort.column]));
  const edit = (row: number, column: number, value: Cell) => {
    const next = rows.map((items) => [...items]);
    const cells = next[row]!;
    while (cells.length <= column) cells.push(null);
    cells[column] = value;
    save?.(next);
  };
  return <div className="difm-data-table"><table>
    {title && <caption>{title}</caption>}
    <thead><tr>{columns.map((column, index) => <th key={index} scope="col"
      aria-sort={sort?.column === index ? (sort.ascending ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => setSort({ column: index, ascending: sort?.column !== index || !sort.ascending })}>
        {column}{sort?.column === index && <span aria-hidden="true">{sort.ascending ? ' ↑' : ' ↓'}</span>}
      </button>
    </th>)}</tr></thead>
    <tbody>{order.map((row) => <tr key={row}>{columns.map((column, index) =>
      <TableCell key={index} content={renderCell?.(row, index)} label={`${column}, row ${row + 1}`} value={rows[row]?.[index]}
        onEdit={save ? (value) => edit(row, index, value) : undefined} />)}</tr>)}</tbody>
  </table></div>;
}
