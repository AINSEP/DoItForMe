import { useT } from '@jini-ai/ui';
import type { FormEvent } from 'react';
import type { CatalogProps } from '../../contracts/view-catalog.ts';
import type { ViewDraft } from '../../contracts/views.ts';

type Form = CatalogProps<'Form'>;
type Field = Form['fields'][number];

function FieldControl({ name, kind, value, required, options }: Field) {
  const t = useT();
  if (kind === 'checkbox') return <input type="checkbox" name={name} required={required} defaultChecked={value === true} />;
  const initial = value === undefined ? '' : String(value);
  if (kind === 'select') return <select name={name} required={required} defaultValue={initial}>
    <option value="">{t('Choose…')}</option>{options?.map((option) => <option key={option}>{option}</option>)}
  </select>;
  return <input name={name} required={required} type={kind} defaultValue={initial} maxLength={500} step={kind === 'number' ? 'any' : undefined} />;
}

function fieldValue({ name, kind }: Field, data: FormData) {
  if (kind === 'checkbox') return data.has(name);
  const value = String(data.get(name) ?? '');
  return kind === 'number' && value !== '' ? Number(value) : value;
}

export function ViewForm({ fields, submitLabel, submit }: Pick<Form, 'fields' | 'submitLabel'> & {
  submit: (values: ViewDraft['params']) => void;
}) {
  const t = useT();
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    submit(Object.fromEntries(fields.map((field) => [field.name, fieldValue(field, data)])));
  };
  return <form className="difm-view-form" onSubmit={onSubmit}>
    {fields.map((field) => <label key={field.name}>{field.label}<FieldControl key={JSON.stringify(field)} {...field} /></label>)}
    <button type="submit" className="difm-button">{submitLabel ?? t('Apply')}</button>
  </form>;
}
