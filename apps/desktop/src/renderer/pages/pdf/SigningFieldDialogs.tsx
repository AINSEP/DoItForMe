import { useT } from '@jini-ai/ui';
import { useState } from 'react';
import { pdfSigningLabels, type PdfSignatureAppearance, type PdfSigningField, type PdfSigningFieldInput, type PdfSigningRect } from '@difm/pdf';
import type { PdfSigningChange } from '../../../contracts/pdf-signing.ts';
import { SignaturePreview } from './SignatureDialog.tsx';
import { Glyph, IconButton } from '../../components/IconButton.tsx';
import { SigningDialog } from './signing-dialog.tsx';

type BaseProps = { field: PdfSigningField; busy: boolean; error: string; close: () => void };
type Percentages = Record<keyof PdfSigningRect, string>;
const dimensions = { x: 'Left (%)', y: 'Top (%)', width: 'Width (%)', height: 'Height (%)' };

export function fieldInput({ kind, signer, required, page, x, y, width, height }: PdfSigningField): PdfSigningFieldInput {
  return { kind, signer, required, page, x, y, width, height };
}

function FieldBounds({ values, setValues }: { values: Percentages; setValues: (values: Percentages) => void }) {
  const t = useT();
  return <fieldset className="difm-sign-bounds">
    <legend>{t('Position and size')}</legend>
    {(Object.keys(dimensions) as (keyof Percentages)[]).map((key) => <label key={key}>{t(dimensions[key])}
      <input type="number" min={key === 'width' || key === 'height' ? 1 : 0} max={100} step={0.01} required
        value={values[key]} onChange={(event) => setValues({ ...values, [key]: event.currentTarget.value })} />
    </label>)}
  </fieldset>;
}

export function EditSigningField({ field, close, busy, error, change }: BaseProps & { change: (change: PdfSigningChange) => void }) {
  const t = useT();
  const [signer, setSigner] = useState(field.signer);
  const [required, setRequired] = useState(field.required);
  const [values, setValues] = useState<Percentages>({
    x: (field.x * 100).toFixed(2), y: (field.y * 100).toFixed(2),
    width: (field.width * 100).toFixed(2), height: (field.height * 100).toFixed(2),
  });
  const [invalid, setInvalid] = useState('');
  const completed = Boolean(field.value);
  return <SigningDialog title={t('{label} · Page {page}', { label: t(pdfSigningLabels[field.kind]), page: field.page })} close={close} busy={busy}>
    <form className="difm-sign-form" onSubmit={(event) => {
      event.preventDefault();
      const { x, y, width, height } = values;
      if (+x + +width > 100.001 || +y + +height > 100.001) { setInvalid('The field must fit within the page.'); return; }
      setInvalid('');
      change({ action: 'edit', fieldId: field.id, field: { ...fieldInput(field), signer, required,
        x: +x / 100, y: +y / 100, width: +width / 100, height: +height / 100 } });
    }}>
      <label>{t('Assigned signer')} <input value={signer} onChange={(event) => setSigner(event.currentTarget.value)} maxLength={120} required disabled={completed || busy} /></label>
      <label className="difm-sign-check"><input type="checkbox" checked={required} onChange={(event) => setRequired(event.currentTarget.checked)} disabled={completed || busy} /> {t('Required')}</label>
      {completed ? <p>{t('Clear the applied value to edit or remove this field.')}</p> : <FieldBounds values={values} setValues={setValues} />}
      {(invalid || error) && <p role="alert">{invalid || error}</p>}
      <div className="difm-pdf-controls">
        {!completed && <IconButton className="difm-icon-button is-danger difm-sign-remove" icon="delete-bin-line" label={t('Remove field')}
          disabled={busy} onClick={() => change({ action: 'remove', fieldId: field.id })} />}
        <button type="button" className="difm-button" disabled={busy} onClick={close}>{t('Cancel')}</button>
        {completed
          ? <button type="button" className="difm-button is-primary" disabled={busy} onClick={() => change({ action: 'clear', fieldId: field.id })}>{t('Clear value')}</button>
          : <button className="difm-button is-primary" disabled={busy || !signer.trim()}>{t('Save field')}</button>}
      </div>
    </form>
  </SigningDialog>;
}

type ApplyProps = BaseProps & { appearance?: PdfSignatureAppearance; apply: (change: PdfSigningChange) => void; adopt: () => void };

function ApplyInput({ field, appearance, adopt, text, checked, setText, setChecked, busy }: Pick<ApplyProps, 'field' | 'appearance' | 'adopt' | 'busy'> & {
  text: string; checked: boolean; setText: (text: string) => void; setChecked: (checked: boolean) => void;
}) {
  const t = useT();
  switch (field.kind) {
    case 'signature':
    case 'initials':
      return appearance ? <div className="difm-sign-apply-preview"><SignaturePreview appearance={appearance} initials={field.kind === 'initials'} /></div>
        : <button type="button" className="difm-button" disabled={busy} onClick={adopt}><Glyph name="quill-pen-line" size={16} />{t('Adopt signature and initials')}</button>;
    case 'text':
      return <label>{t('Text')} <input required maxLength={300} value={text} onChange={(event) => setText(event.currentTarget.value)} /></label>;
    case 'checkbox':
      return <label className="difm-sign-check"><input type="checkbox" checked={checked} onChange={(event) => setChecked(event.currentTarget.checked)} /> {t('Checked')}</label>;
    case 'date':
      return <p>{new Date().toLocaleDateString('en-CA')}</p>;
    case 'name':
      return <p>{field.signer}</p>;
  }
}

function makeApply(field: PdfSigningField, appearance: PdfSignatureAppearance | undefined, text: string, checked: boolean): PdfSigningChange {
  return { action: 'apply', fieldId: field.id,
    ...(appearance ? { appearance } : {}), ...(field.kind === 'text' ? { text } : {}), ...(field.kind === 'checkbox' ? { checked } : {}) };
}

function applyButton({ field, appearance, text, checked, busy }: Pick<ApplyProps, 'field' | 'appearance' | 'busy'> & { text: string; checked: boolean }) {
  switch (field.kind) {
    case 'signature': return { disabled: busy || !appearance, label: 'Apply signature' };
    case 'initials': return { disabled: busy || !appearance, label: 'Apply initials' };
    case 'text': return { disabled: busy || !text.trim(), label: 'Apply value' };
    case 'checkbox': return { disabled: busy || (field.required && !checked), label: 'Apply value' };
    default: return { disabled: busy, label: 'Apply value' };
  }
}

export function ApplySigningField(props: ApplyProps) {
  const t = useT();
  const { field, appearance, close, busy, error, apply } = props;
  const [text, setText] = useState('');
  const [checked, setChecked] = useState(false);
  const mark = field.kind === 'signature' || field.kind === 'initials';
  const { disabled, label } = applyButton({ field, appearance, text, checked, busy });
  return <SigningDialog title={t('{label} · Page {page}', { label: t(pdfSigningLabels[field.kind]), page: field.page })} close={close} busy={busy}>
    <form className="difm-sign-form" onSubmit={(event) => {
      event.preventDefault();
      if (!disabled) apply(makeApply(field, mark ? appearance : undefined, text, checked));
    }}>
      <p>{field.signer} · {field.required ? t('Required') : t('Optional')}</p>
      <ApplyInput {...props} text={text} checked={checked} setText={setText} setChecked={setChecked} />
      {mark && appearance && <p>{t('Applying this mark adds it to the signing draft for this PDF.')}</p>}
      {error && <p role="alert">{t(error)}</p>}
      <div className="difm-pdf-controls">
        <button type="button" className="difm-button" disabled={busy} onClick={close}>{t('Cancel')}</button>
        <button className="difm-button is-primary" disabled={disabled}>{t(label)}</button>
      </div>
    </form>
  </SigningDialog>;
}
