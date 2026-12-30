import { operationError } from '@difm/contracts';
import { useEffect, useRef, useState } from 'react';
import type { CollectionSnapshot, RecordMutation, RecordRow, RecordValues } from '@difm/contracts';
import type { CatalogProps } from '@difm/contracts';
import type { ViewDraft } from '@difm/contracts';
import { ViewForm } from './ViewForm.tsx';
import type { ComponentType } from 'react';
import type { Translate } from '../types.ts';

type Mode = 'List' | 'Board' | 'Grid';
type Write = (mutation: RecordMutation) => Promise<boolean>;
type Choose = (row: RecordRow) => void;
const current = (row: RecordRow, target?: string) => row.id === target || undefined;
type Schema = CollectionSnapshot['schema'];

function display(t: Translate, value: RecordValues[string] | undefined) {
  return value === null || value === undefined || value === '' ? '—' : typeof value === 'boolean' ? t(value ? 'Yes' : 'No') : String(value);
}

type DisplayProps = { rows: RecordRow[]; schema: Schema; choose: Choose; t: Translate; target?: string };

function RowList({ rows, schema, choose, t, target }: DisplayProps) {
  return rows.length ? <ul className="difm-record-list">{rows.map((row) => <li key={row.id} aria-current={current(row, target)}>
    <dl>{schema.fields.map(({ id, title }) => <div key={id}><dt>{title}</dt><dd>{display(t, row.values?.[id])}</dd></div>)}</dl>
    <button type="button" className="difm-button" onClick={() => choose(row)}>{t('Edit row')}</button>
  </li>)}</ul> : <p>{t('No records.')}</p>;
}

function RowGrid({ rows, schema, choose, t, target }: DisplayProps) {
  return <div className="difm-record-scroll"><table>
    <thead><tr>{schema.fields.map(({ id, title }) => <th scope="col" key={id}>{title}</th>)}<th scope="col">{t('Actions')}</th></tr></thead>
    <tbody>{rows.map((row) => <tr key={row.id} aria-current={current(row, target)}>{schema.fields.map(({ id }) => <td key={id}>{display(t, row.values?.[id])}</td>)}
      <td><button type="button" className="difm-button" onClick={() => choose(row)}>{t('Edit row')}</button></td></tr>)}</tbody>
  </table></div>;
}

function RowBoard({ rows, schema, choose, t, target }: DisplayProps) {
  const field = schema.fields.find(({ id }) => id === schema.statusField);
  const groups = [{ value: null, title: 'No status' }, ...field?.options?.map((value) => ({ title: value, value })) ?? []];
  return <div className="difm-record-board">{groups.filter(({ value }) => value !== null ||
    rows.some(({ values }) => field && values?.[field.id] === null)).map(({ value, title }) =>
    <section className="difm-view-card" key={value ?? ''}><h4>{title}</h4>
      <RowList t={t} target={target} schema={schema} rows={rows.filter(({ values }) => field && values?.[field.id] === value)} choose={choose} />
    </section>)}</div>;
}

function editorFields(schema: Schema, row: RecordRow): CatalogProps<'Form'>['fields'] {
  return schema.fields.map(({ id, title, type, required, options }) => ({
    name: id, label: title, kind: type === 'boolean' ? 'checkbox' : type === 'status' ? 'select' : type,
    required: type !== 'boolean' && required, options, value: row.values?.[id] ?? undefined,
  }));
}

function EditRecord({ schema, row, write, close, t, DialogX }: { schema: Schema; row: RecordRow; write: Write; close: () => void; t: Translate; DialogX: ComponentType<{ onClose(): void }> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const [busy, setBusy] = useState(false);
  const [error, report] = useState('');
  const target = { row: row.id, rowRevision: row.revision };
  const apply = async (input: RecordMutation) => {
    setBusy(true);
    report('');
    try { if (await write(input)) close(); }
    catch (problem) { report(operationError({ error: problem, fallback: 'Could not update the record.' })); }
    finally { setBusy(false); }
  };
  const submit = (input: ViewDraft['params']) => {
    const values = Object.fromEntries(schema.fields.map(({ id, type }) => [id, input[id] === '' && type !== 'text' ? null : input[id]])) as RecordValues;
    void apply({ operation: 'patch', ...target, values });
  };
  return <dialog className="difm-view-dialog" ref={dialog} onCancel={close} aria-label={t('Edit record')}>
    <DialogX onClose={close} />
    <h3>{t('Edit record')}</h3>
    <fieldset disabled={busy}><ViewForm t={t} fields={editorFields(schema, row)} submitLabel={t('Save record')} submit={submit} />
      <div className="difm-view-controls">
        <button type="button" className="difm-button" disabled={!row.canUndo} onClick={() => void apply({ operation: 'undo', ...target })}>{t('Undo row change')}</button>
        <button type="button" className="difm-button" onClick={() => void apply({ operation: 'delete', ...target })}>{t('Delete row')}</button>
        <button type="button" className="difm-button" onClick={close}>{t('Cancel')}</button>
      </div>
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </dialog>;
}

function DeletedRows({ rows, write, t }: { rows: RecordRow[]; write: Write; t: Translate }) {
  const [error, report] = useState('');
  const [busy, setBusy] = useState(false);
  return rows.length > 0 && <details><summary>{t('Deleted records (')}{rows.length})</summary>
    {rows.map(({ id, revision }) => <p key={id}>{t('Record')} {id.slice(0, 8)} <button type="button" disabled={busy} className="difm-button" onClick={() => {
      setBusy(true);
      report('');
      void write({ operation: 'undo', row: id, rowRevision: revision })
        .catch((problem) => report(operationError({ error: problem, fallback: 'Could not restore the record.' }))).finally(() => setBusy(false));
    }}>{t('Restore record')}</button></p>)}
    {error && <p role="alert">{error}</p>}
  </details>;
}

/** A record that is still loading is not the same as one the refreshed query does not contain. */
function TargetNotice({ target, data, t }: { target?: string; data?: CollectionSnapshot; t: Translate }) {
  if (!data) return <p role="status">{target ? t('Waiting for the requested record…') : t('Collection records appear after the binding refreshes.')}</p>;
  if (!target || data.rows.some(({ id }) => id === target)) return null;
  if (data.deleted.some(({ id }) => id === target)) return <p role="status">{t('The requested record was deleted.')}</p>;
  return <p role="status">{data.more ? t('The requested record is not in the first results shown.') : t('The requested record was not found.')}</p>;
}

export function CollectionView({ title, data, write, t, DialogX, target }: Pick<CatalogProps<'Collection'>, 'title' | 'data'> & { write: Write; t: Translate; DialogX: ComponentType<{ onClose(): void }>; target?: string }) {
  const [mode, select] = useState<Mode>('List');
  const [editor, choose] = useState<RecordRow>();
  const section = useRef<HTMLElement>(null);
  const found = data?.rows.some(({ id }) => id === target);
  useEffect(() => { section.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [target, found, mode]);
  if (!data) return <TargetNotice t={t} target={target} />;
  const { schema, rows, deleted, more } = data;
  const modes: Mode[] = schema.statusField ? ['List', 'Board', 'Grid'] : ['List', 'Grid'];
  const Display = mode === 'Board' && schema.statusField ? RowBoard : mode === 'Grid' ? RowGrid : RowList;
  return <section className="difm-view-card" ref={section}>
    <h3>{title ?? schema.title}</h3>
    <TargetNotice t={t} target={target} data={data} />
    <div className="difm-view-controls" aria-label={t('Record views')}>
      {modes.map((name) => <button key={name} className="difm-button" type="button" aria-pressed={name === mode}
        onClick={() => select(name)}>{name}</button>)}
    </div>
    <Display t={t} target={target} rows={rows} schema={schema} choose={choose} />
    {more && <p>{t('Showing the first')} {rows.length} {t('records for this query.')}</p>}
    <DeletedRows t={t} rows={deleted} write={write} />
    {editor && <EditRecord t={t} DialogX={DialogX} key={editor.id} schema={schema} row={editor} write={write} close={() => choose(undefined)} />}
  </section>;
}
