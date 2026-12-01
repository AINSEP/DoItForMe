import { useEffect, useRef, useState } from 'react';
import type { CollectionSnapshot, RecordMutation, RecordRow, RecordValues } from '../../contracts/records.ts';
import type { CatalogProps } from '../../contracts/view-catalog.ts';
import type { ViewDraft } from '../../contracts/views.ts';
import { describeError } from './live-data.ts';
import { ViewForm } from './ViewForm.tsx';

type Mode = 'List' | 'Board' | 'Grid';
type Write = (mutation: RecordMutation) => Promise<boolean>;
type Choose = (row: RecordRow) => void;
type Schema = CollectionSnapshot['schema'];

function display(value: RecordValues[string] | undefined) {
  return value === null || value === undefined || value === '' ? '—' : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value);
}

function RowList({ rows, schema, choose }: { rows: RecordRow[]; schema: Schema; choose: Choose }) {
  return rows.length ? <ul className="difm-record-list">{rows.map((row) => <li key={row.id}>
    <dl>{schema.fields.map(({ id, title }) => <div key={id}><dt>{title}</dt><dd>{display(row.values?.[id])}</dd></div>)}</dl>
    <button type="button" className="difm-button" onClick={() => choose(row)}>Edit row</button>
  </li>)}</ul> : <p>No records.</p>;
}

function RowGrid({ rows, schema, choose }: { rows: RecordRow[]; schema: Schema; choose: Choose }) {
  return <div className="difm-record-scroll"><table>
    <thead><tr>{schema.fields.map(({ id, title }) => <th scope="col" key={id}>{title}</th>)}<th scope="col">Actions</th></tr></thead>
    <tbody>{rows.map((row) => <tr key={row.id}>{schema.fields.map(({ id }) => <td key={id}>{display(row.values?.[id])}</td>)}
      <td><button type="button" className="difm-button" onClick={() => choose(row)}>Edit row</button></td></tr>)}</tbody>
  </table></div>;
}

function RowBoard({ rows, schema, choose }: { rows: RecordRow[]; schema: Schema; choose: Choose }) {
  const field = schema.fields.find(({ id }) => id === schema.statusField);
  const groups = [{ value: null, title: 'No status' }, ...field?.options?.map((value) => ({ title: value, value })) ?? []];
  return <div className="difm-record-board">{groups.filter(({ value }) => value !== null ||
    rows.some(({ values }) => field && values?.[field.id] === null)).map(({ value, title }) =>
    <section className="difm-view-card" key={value ?? ''}><h4>{title}</h4>
      <RowList schema={schema} rows={rows.filter(({ values }) => field && values?.[field.id] === value)} choose={choose} />
    </section>)}</div>;
}

function editorFields(schema: Schema, row: RecordRow): CatalogProps<'Form'>['fields'] {
  return schema.fields.map(({ id, title, type, required, options }) => ({
    name: id, label: title, kind: type === 'boolean' ? 'checkbox' : type === 'status' ? 'select' : type,
    required: type !== 'boolean' && required, options, value: row.values?.[id] ?? undefined,
  }));
}

function EditRecord({ schema, row, write, close }: { schema: Schema; row: RecordRow; write: Write; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const [busy, setBusy] = useState(false);
  const [error, report] = useState('');
  const target = { row: row.id, rowRevision: row.revision };
  const apply = async (input: RecordMutation) => {
    setBusy(true);
    report('');
    try { if (await write(input)) close(); }
    catch (problem) { report(describeError(problem, 'Could not update the record.')); }
    finally { setBusy(false); }
  };
  const submit = (input: ViewDraft['params']) => {
    const values = Object.fromEntries(schema.fields.map(({ id, type }) => [id, input[id] === '' && type !== 'text' ? null : input[id]])) as RecordValues;
    void apply({ operation: 'patch', ...target, values });
  };
  return <dialog className="difm-view-dialog" ref={dialog} onCancel={close} aria-label="Edit record">
    <h3>Edit record</h3>
    <fieldset disabled={busy}><ViewForm fields={editorFields(schema, row)} submitLabel="Save record" submit={submit} />
      <div className="difm-view-controls">
        <button type="button" className="difm-button" disabled={!row.canUndo} onClick={() => void apply({ operation: 'undo', ...target })}>Undo row change</button>
        <button type="button" className="difm-button" onClick={() => void apply({ operation: 'delete', ...target })}>Delete row</button>
        <button type="button" className="difm-button" onClick={close}>Cancel</button>
      </div>
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </dialog>;
}

function DeletedRows({ rows, write }: { rows: RecordRow[]; write: Write }) {
  const [error, report] = useState('');
  const [busy, setBusy] = useState(false);
  return rows.length > 0 && <details><summary>Deleted records ({rows.length})</summary>
    {rows.map(({ id, revision }) => <p key={id}>Record {id.slice(0, 8)} <button type="button" disabled={busy} className="difm-button" onClick={() => {
      setBusy(true);
      report('');
      void write({ operation: 'undo', row: id, rowRevision: revision })
        .catch((problem) => report(describeError(problem, 'Could not restore the record.'))).finally(() => setBusy(false));
    }}>Restore record</button></p>)}
    {error && <p role="alert">{error}</p>}
  </details>;
}

export function CollectionView({ title, data, write }: Pick<CatalogProps<'Collection'>, 'title' | 'data'> & { write: Write }) {
  const [mode, select] = useState<Mode>('List');
  const [editor, choose] = useState<RecordRow>();
  if (!data) return <p role="status">Collection records appear after the binding refreshes.</p>;
  const { schema, rows, deleted, more } = data;
  const modes: Mode[] = schema.statusField ? ['List', 'Board', 'Grid'] : ['List', 'Grid'];
  const Display = mode === 'Board' && schema.statusField ? RowBoard : mode === 'Grid' ? RowGrid : RowList;
  return <section className="difm-view-card">
    <h3>{title ?? schema.title}</h3>
    <div className="difm-view-controls" aria-label="Record views">
      {modes.map((name) => <button key={name} className="difm-button" type="button" aria-pressed={name === mode}
        onClick={() => select(name)}>{name}</button>)}
    </div>
    <Display rows={rows} schema={schema} choose={choose} />
    {more && <p>Showing the first {rows.length} records for this query.</p>}
    <DeletedRows rows={deleted} write={write} />
    {editor && <EditRecord key={editor.id} schema={schema} row={editor} write={write} close={() => choose(undefined)} />}
  </section>;
}
