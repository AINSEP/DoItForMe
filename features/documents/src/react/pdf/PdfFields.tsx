import type { DocumentsUi } from '../ports.js';
import { useId, type ReactNode } from 'react';
import type { PdfField, PdfValue } from '@difm/pdf';

interface FieldProps {
  field: PdfField;
  value: PdfValue;
  change: (value: PdfValue) => void;
}

function ChoiceInput({ ui, field, value, change }: FieldProps & { ui: DocumentsUi }) {
  const { useT } = ui;
  const t = useT();
  const options = field.options;
  const selected = typeof value === 'string' ? [value] : Array.isArray(value) ? value : [];
  const indices = options.flatMap((option, index) => selected.includes(option) ? [String(index)] : []);
  return <select multiple={field.multiple} value={field.multiple ? indices : indices[0] ?? ''}
    aria-required={field.required} onChange={(event) => {
      const chosen = Array.from(event.currentTarget.selectedOptions, ({ value }) => value);
      const values = chosen.filter((index) => index !== '').map((index) => options[Number(index)]!);
      change(field.multiple ? values : values[0] ?? null);
    }}>
    {!field.multiple && <option value="">{t('Choose…')}</option>}
    {options.map((option, index) => <option key={index} value={index}>{field.optionLabels?.[index] ?? option}</option>)}
  </select>;
}

function FieldLabel({ ui, field, children }: { field: PdfField; children: ReactNode } & { ui: DocumentsUi }) {
  const { useT } = ui;
  const t = useT();
  return <label className="difm-pdf-field">
    <span>{field.name}{field.required && <small>{t('Required')}</small>}</span>
    {children}
  </label>;
}

function FieldInput({ ui, field, value, change }: FieldProps & { ui: DocumentsUi }) {
  const optionsId = useId();
  if (field.type === 'checkbox') return <FieldLabel ui={ui} field={field}>
    <input type="checkbox" checked={value === true} aria-required={field.required}
      onChange={(event) => change(event.currentTarget.checked)} />
  </FieldLabel>;
  if (field.type === 'text' || field.editable) return <FieldLabel ui={ui} field={field}>
    <input value={typeof value === 'string' ? value : ''} aria-required={field.required}
      list={field.editable ? optionsId : undefined} onChange={(event) => change(event.currentTarget.value)} />
    {field.editable && <datalist id={optionsId}>
      {field.options.map((option, index) => <option key={index} value={option}>{field.optionLabels?.[index]}</option>)}
    </datalist>}
  </FieldLabel>;
  return <FieldLabel ui={ui} field={field}><ChoiceInput ui={ui} field={field} value={value} change={change} /></FieldLabel>;
}

export function PdfFields({ ui, fields, values, onChange }: {
  fields: readonly PdfField[]; values: Readonly<Record<string, PdfValue>>; onChange: (input: { name: string; value: PdfValue }) => void;
} & { ui: DocumentsUi }) {
  const { useT } = ui;
  const t = useT();
  const editable = fields.filter(({ readOnly, type }) => !readOnly && ['text', 'checkbox', 'radio', 'dropdown', 'list'].includes(type));
  if (!editable.length) return null;
  return <aside className="difm-pdf-fields" aria-label={t('Form fields')}>
    <h2>{t('Form fields')}</h2>
    {editable.map((field) => <FieldInput ui={ui} key={field.name} field={field}
      value={Object.hasOwn(values, field.name) ? values[field.name]! : field.value}
      change={(value) => onChange({ name: field.name, value })} />)}
  </aside>;
}
