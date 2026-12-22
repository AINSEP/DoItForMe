import { catalogScanFormFailure } from '../../core/catalog.js';
import { RemixIcon, useT } from '@jini-ai/ui';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  fieldsSchema, maxExtractColumns, maxScanPages, pageRange, tableSchema, type FieldsSchema, type ScanEngine, type ScanRange, type TableSchema,
} from '@difm/contracts';

type RangeInput = { first: string; last: string };
type FieldInput = { key: number; name: string; labels: string; type: FieldsSchema['fields'][number]['type']; locate: 'label' | 'firstLine' };
export type Prepare = ({ range, ...mode }: { range?: ScanRange } & (
  { mode: 'fields'; schema: FieldsSchema } | { mode: 'table'; schema: TableSchema }
)) => Promise<void>;

function PageRange({ value, change, pageCount, useTHook = useT }: { value: RangeInput; change: (value: RangeInput) => void; pageCount: number | null } & { useTHook?: typeof useT }) {
  const t = useTHook();
  return <div className="difm-scan-range" role="group" aria-label={t('Page range')}>
    <label>{t('First page')} <input type="number" min="1" max={pageCount ?? 10_000} step="1" placeholder={t('All')}
      value={value.first} onChange={(event) => change({ ...value, first: event.target.value })} /></label>
    <label>{t('Last page')} <input type="number" min="1" max={pageCount ?? 10_000} step="1" placeholder={t('All')}
      value={value.last} onChange={(event) => change({ ...value, last: event.target.value })} /></label>
    <small>{pageCount !== null && <>{t('({pageCount} total)', { pageCount })} </>}{t('Leave both blank for all available pages. Up to')} {maxScanPages} {t('per run.')}</small>
  </div>;
}

function usePageRange() {
  const [value, change] = useState<RangeInput>({ first: '', last: '' });
  const read = () => {
    if (!value.first && !value.last) return undefined;
    const range = pageRange.safeParse({ first: Number(value.first), last: Number(value.last) });
    if (!range.success) throw new Error('Enter first and last pages in order, up to {maxScanPages} pages.');
    return range.data;
  };
  return { value, change, read };
}

function useForm() {
  const [error, setError] = useState('');
  const handle = (run: () => Promise<void>) => (event: FormEvent) => {
    event.preventDefault();
    setError('');
    void Promise.resolve().then(run).catch((error: unknown) => {
      setError(catalogScanFormFailure(error));
    });
  };
  return { error, handle };
}

function ocrDisabled({ busy, engine, visionEngine }: { busy: boolean; engine: ScanEngine; visionEngine: string | null }) {
  return busy || (engine === 'vision' && !visionEngine);
}

export function OcrForm({ pageCount, isPdf, visionEngine, busy, run, children, useTHook = useT, usePageRangeHook = usePageRange, useFormHook = useForm }: {
  pageCount: number | null; isPdf: boolean; visionEngine: string | null; busy: boolean; children?: ReactNode;
  run: (options: { engine: ScanEngine; range?: ScanRange }) => Promise<void>;
} & { useTHook?: typeof useT; usePageRangeHook?: typeof usePageRange; useFormHook?: typeof useForm }) {
  const t = useTHook();
  const [engine, setEngine] = useState<ScanEngine>('local');
  const range = usePageRangeHook();
  const { handle, error } = useFormHook();
  const submit = handle(() => run({ engine, range: range.read() }));
  const disabled = ocrDisabled({ busy, engine, visionEngine });
  return <form onSubmit={submit} className="difm-scan-form" aria-label={t('Recognize text')}>
    <fieldset disabled={busy} className="difm-scan-plain">
      <label>{t('OCR engine')} <select value={engine} onChange={(event) => setEngine(event.target.value as ScanEngine)}>
        <option value="local">{t('Local OCR (English)')}</option>
        <option value="vision" disabled={!visionEngine}>{visionEngine ? t('Selected engine ({visionEngine})', { visionEngine }) : t('Vision engine unavailable')}</option>
      </select></label>
      {engine === 'vision' && visionEngine && <small>{t('Run OCR sends the selected page images to')} {visionEngine} {t('for transcription.')}</small>}
      {isPdf && <PageRange {...range} pageCount={pageCount} />}
    </fieldset>
    {error && <p role="alert">{t(error, { maxScanPages })}</p>}
    <footer className="difm-scan-actions">
      {children}
      <button className="difm-button is-primary" disabled={disabled}>{t('Run OCR')}</button>
    </footer>
  </form>;
}

const emptyField = (key: number): FieldInput => ({ key, name: '', labels: '', type: 'text', locate: 'label' });
const splitLabels = (input: string) => input.split(',').map((value) => value.trim()).filter(Boolean);
const defineColumn = ({ name, labels, type }: FieldInput) => ({ name, labels: splitLabels(labels), type });

function FieldDefinition({ field, index, mode, remove, change, useTHook = useT }: {
  field: FieldInput; index: number; mode: 'fields' | 'table'; remove?: () => void; change: (field: FieldInput) => void;
} & { useTHook?: typeof useT }) {
  const t = useTHook();
  const isField = mode === 'fields';
  const label = (isField ? t('Field') : t('Column')) + ' ' + (index + 1);
  return <div className="difm-scan-column" role="group" aria-label={label}>
    <div className="difm-scan-column-head"><strong>{label}</strong>
      {remove && <button type="button" className="difm-icon-button" title={t('Remove') + ' ' + (isField ? t('field') : t('column'))}
        aria-label={t('Remove') + ' ' + (isField ? t('field') : t('column'))} onClick={remove}><RemixIcon name="delete-bin-line" size={16} /></button>}
    </div>
    <label>{t('Name')} <input required maxLength={100} value={field.name} onChange={(event) => change({ ...field, name: event.target.value })} /></label>
    <label>{t('Type')} <select value={field.type} onChange={(event) => change({ ...field, type: event.target.value as FieldInput['type'] })}>
      {['text', 'number', 'boolean', 'date'].map((type) => <option key={type} value={type}>{t(type)}</option>)}
    </select></label>
    {isField && <label>{t('Find value by')} <select value={field.locate} onChange={(event) => change({ ...field, locate: event.target.value as FieldInput['locate'] })}>
      <option value="label">{t('Printed label')}</option><option value="firstLine">{t('First line')}</option>
    </select></label>}
    {(!isField || field.locate === 'label') && <label className="difm-scan-wide">{isField ? t('Alternate labels') : t('Alternate headers')}
      <input maxLength={820} placeholder={t('Separate with commas')} value={field.labels} onChange={(event) => change({ ...field, labels: event.target.value })} />
    </label>}
  </div>;
}

function useDefinitions() {
  const [fields, setFields] = useState([emptyField(0)]);
  const add = () => setFields((list) => [...list, emptyField(list.at(-1)!.key + 1)]);
  const remove = (key: number) => setFields((list) => list.filter((field) => field.key !== key));
  const change = (updated: FieldInput) => setFields((list) => list.map((field) => field.key === updated.key ? updated : field));
  return { fields, add, remove, change };
}

function extractDefinition({ mode, fields, infer, stop }: { mode: 'fields' | 'table'; fields: FieldInput[]; infer: boolean; stop: string }): Parameters<Prepare>[0] {
  if (mode === 'fields') {
    const schema = fieldsSchema.safeParse({ fields: fields.map((field) => ({ ...defineColumn(field), locate: field.locate })) });
    if (!schema.success) throw new Error('Use unique field names and up to eight alternate labels per field.');
    return { mode, schema: schema.data };
  }
  const schema = tableSchema.safeParse({ columns: infer ? undefined : fields.map(defineColumn), stopLabels: splitLabels(stop) });
  if (!schema.success) throw new Error('Use unique column names, up to eight alternate headers per column, and up to twelve stop labels.');
  return { mode, schema: schema.data };
}

const showDefinitions = ({ mode, infer }: { mode: string; infer: boolean }) => mode === 'fields' || !infer;
const fieldRemoval = ({ canRemove, key, remove }: { canRemove: boolean; key: number; remove: (key: number) => void }) =>
  canRemove ? () => remove(key) : undefined;

function TableOptions({ mode, infer, stop, setInfer, setStop, useTHook = useT }: {
  mode: 'fields' | 'table'; infer: boolean; stop: string;
  setInfer: (value: boolean) => void; setStop: (value: string) => void; useTHook?: typeof useT;
}) {
  const t = useTHook();
  if (mode !== 'table') return null;
  return <>
    <label className="difm-scan-check"><input type="checkbox" checked={infer} onChange={(event) => setInfer(event.target.checked)} /> {t('Infer text columns')}</label>
    <label>{t('Stop labels')} <input value={stop} maxLength={1230} placeholder={t('Separate with commas')} onChange={(event) => setStop(event.target.value)} /></label>
  </>;
}

export function ExtractForm({ pageCount, isPdf, busy, run, children, useTHook = useT, useDefinitionsHook = useDefinitions, usePageRangeHook = usePageRange, useFormHook = useForm }: {
  pageCount: number | null; isPdf: boolean; busy: boolean; run: Prepare; children?: ReactNode;
} & { useTHook?: typeof useT; useDefinitionsHook?: typeof useDefinitions; usePageRangeHook?: typeof usePageRange; useFormHook?: typeof useForm }) {
  const t = useTHook();
  const [mode, setMode] = useState<'fields' | 'table'>('fields');
  const [infer, setInfer] = useState(false);
  const [stop, setStop] = useState('');
  const { fields, add, remove, change } = useDefinitionsHook();
  const range = usePageRangeHook();
  const { error, handle } = useFormHook();
  const submit = handle(() => run({ ...extractDefinition({ mode, fields, infer, stop }), range: range.read() }));
  const showFields = showDefinitions({ mode, infer });
  const canRemove = fields.length > 1;
  return <form onSubmit={submit} className="difm-scan-form" aria-label={t('Extract data')}>
    <fieldset disabled={busy} className="difm-scan-plain">
      <label>{t('Extraction')} <select value={mode} onChange={(event) => setMode(event.target.value as typeof mode)}>
        <option value="fields">{t('Fields (one row)')}</option><option value="table">{t('Table (many rows)')}</option>
      </select></label>
      {isPdf && <PageRange {...range} pageCount={pageCount} />}
      <TableOptions mode={mode} infer={infer} stop={stop} setInfer={setInfer} setStop={setStop} />
      {showFields && fields.map((field, index) => <FieldDefinition key={field.key} field={field} index={index} mode={mode}
        change={change} remove={fieldRemoval({ canRemove, key: field.key, remove })} />)}
      {showFields && <div><button type="button" className="difm-button" disabled={fields.length >= maxExtractColumns} onClick={add}>
        {t('Add')} {mode === 'fields' ? t('field') : t('column')}
      </button></div>}
    </fieldset>
    {error && <p role="alert">{t(error, { maxScanPages })}</p>}
    <footer className="difm-scan-actions">
      {children}
      <button className="difm-button is-primary" disabled={busy}>{t('Prepare review')}</button>
    </footer>
  </form>;
}
