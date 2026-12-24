import type { DocumentsUi } from '../ports.js';
import { useEffect, useRef, useState } from 'react';
import { formatPdfSigningDate, pdfSigningDateFormats, pdfSigningLabels, type PdfSignatureAppearance, type PdfSigningField, type PdfSigningFieldInput } from '@jini-ai/office/pdf';
import type { PdfSigningChange } from '@jini-ai/office/pdf';
import { SignaturePreview } from './SignatureDialog.js';
import { SigningDialog } from './signing-dialog.js';

type BaseProps = { field: PdfSigningField; busy: boolean; error: string; close: () => void };
export function fieldInput({ kind, signer, required, page, x, y, width, height, label, dateFormat }: PdfSigningField): PdfSigningFieldInput {
  return { kind, signer, required, page, x, y, width, height, label, dateFormat };
}

/** Settings typed for a field and not saved yet. */
export type FieldDraft = Partial<Pick<PdfSigningFieldInput, 'signer' | 'required' | 'dateFormat'>>;

type EditProps = BaseProps & { change: (change: PdfSigningChange) => void; draft?: FieldDraft; editDraft: (patch: FieldDraft) => void };

export function EditSigningField({ ui, field, close, busy, error, change, draft, editDraft }: EditProps & { ui: DocumentsUi }) {
  const { useT, IconButton } = ui;
  const t = useT();
  const completed = Boolean(field.value);
  // A completed field can no longer change, so it shows what it holds.
  const { signer, required, dateFormat } = completed ? field : { ...field, ...draft };
  const requiredSigner = field.kind !== 'signature' && field.kind !== 'initials';
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => closeButton.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);
  const title = t('{label} · Page {page}', { label: t(pdfSigningLabels[field.kind]), page: field.page });
  return <form className="difm-sign-form" aria-label={title}
    onSubmit={(event) => {
      event.preventDefault();
      change({ action: 'edit', fieldId: field.id, field: { ...fieldInput(field), signer, required, dateFormat: field.kind === 'date' ? dateFormat : undefined } });
    }}>
      <header><h3>{title}</h3><IconButton ref={closeButton} icon="close-line" label={t('Close')} disabled={busy} onClick={close} /></header>
      <label>{t('Assigned signer')} <input value={signer} onChange={(event) => editDraft({ signer: event.currentTarget.value })} maxLength={120} required={requiredSigner} disabled={completed || busy} /></label>
      {field.kind === 'date' && <label>{t('Date format')} <select value={dateFormat ?? ''} disabled={completed || busy}
        onChange={(event) => editDraft({ dateFormat: pdfSigningDateFormats.find((format) => format === event.currentTarget.value) })}>
        <option value="">{t('Local date format')}</option>
        {pdfSigningDateFormats.map((format) => <option key={format}>{format}</option>)}
      </select></label>}
      <label className="difm-sign-check"><input type="checkbox" checked={required} onChange={(event) => editDraft({ required: event.currentTarget.checked })} disabled={completed || busy} /> {t('Required')}</label>
      {completed && <p>{t('Clear the applied value to edit or remove this field.')}</p>}
      {error && <p role="alert">{t(error)}</p>}
      <EditFieldActions {...{ t, field, busy, close, change, completed, IconButton }} signerRequired={requiredSigner} signer={signer} />
  </form>;
}

function EditFieldActions({ t, IconButton, field, busy, close, change, completed, signerRequired, signer }: Omit<BaseProps, 'error'> & {
  t: ReturnType<DocumentsUi['useT']>; IconButton: DocumentsUi['IconButton']; change: (change: PdfSigningChange) => void;
  completed: boolean; signerRequired: boolean; signer: string;
}) {
  return <div className="difm-pdf-controls">
    {!completed && <IconButton className="difm-icon-button is-danger difm-sign-remove" icon="delete-bin-line" label={t('Remove field')}
      disabled={busy} onClick={() => change({ action: 'remove', fieldId: field.id })} />}
    <button type="button" className="difm-button" disabled={busy} onClick={close}>{t('Cancel')}</button>
    {completed
      ? <button type="button" className="difm-button is-primary" disabled={busy} onClick={() => change({ action: 'clear', fieldId: field.id })}>{t('Clear value')}</button>
      : <button className="difm-button is-primary" disabled={busy || (signerRequired && !signer.trim())}>{t('Save field')}</button>}
  </div>;
}

type ApplyProps = BaseProps & { appearance?: PdfSignatureAppearance; apply: (change: PdfSigningChange) => void; adopt: () => void };

function SigningDate({ ui, field, text, setText, busy }: { ui: DocumentsUi; field: PdfSigningField; text: string; setText: (text: string) => void; busy: boolean }) {
  const { DatePicker, useT } = ui;
  const t = useT();
  const [date, setDate] = useState(() => new Date().toLocaleDateString('sv-SE'));
  const [typed, setTyped] = useState<string>();
  // A picked day is submitted as ISO, because the host may read a local date in a different order.
  const shown = typed ?? (text && formatPdfSigningDate(text, field.dateFormat));
  return <div className="difm-date-field">
    <label>{t('Date signed')} <input required maxLength={100} value={shown} disabled={busy}
      onChange={(event) => { setTyped(event.currentTarget.value); setText(event.currentTarget.value); }} /></label>
    <DatePicker date={date} disabled={busy} onSelect={(day) => {
      setDate(day);
      setTyped(undefined);
      setText(day);
    }} />
  </div>;
}

function ApplyInput({ ui, field, appearance, adopt, text, checked, setText, setChecked, busy }: Pick<ApplyProps, 'field' | 'appearance' | 'adopt' | 'busy'> & {
  text: string; checked: boolean; setText: (text: string) => void; setChecked: (checked: boolean) => void;
} & { ui: DocumentsUi }) {
  const { useT, Glyph } = ui;
  const t = useT();
  switch (field.kind) {
    case 'signature':
    case 'initials':
      return appearance ? <div className="difm-sign-apply-preview"><SignaturePreview ui={ui} appearance={appearance} initials={field.kind === 'initials'} /></div>
        : <button type="button" className="difm-button" disabled={busy} onClick={adopt}><Glyph name="quill-pen-line" size={16} />{t('Adopt signature and initials')}</button>;
    case 'text':
      return <label>{t('Text')} <input required maxLength={300} value={text} onChange={(event) => setText(event.currentTarget.value)} /></label>;
    case 'email':
      return <label>{t('Email')} <input type="email" required maxLength={300} value={text} onChange={(event) => setText(event.currentTarget.value)} /></label>;
    case 'checkbox':
      return <label className="difm-sign-check"><input type="checkbox" checked={checked} onChange={(event) => setChecked(event.currentTarget.checked)} /> {t('Checked')}</label>;
    case 'date':
      return <SigningDate ui={ui} field={field} text={text} setText={setText} busy={busy} />;
    case 'name':
      return <p>{field.signer}</p>;
  }
}

function makeApply(field: PdfSigningField, appearance: PdfSignatureAppearance | undefined, text: string, checked: boolean): PdfSigningChange {
  return { action: 'apply', fieldId: field.id,
    ...(appearance ? { appearance } : {}), ...(['text', 'email', 'date'].includes(field.kind) ? { text } : {}), ...(field.kind === 'checkbox' ? { checked } : {}) };
}

function markAction(kind: 'signature' | 'initials') {
  return kind === 'signature' ? 'Apply signature' : 'Apply initials';
}

function applyButton({ field, appearance, text, checked, busy }: Pick<ApplyProps, 'field' | 'appearance' | 'busy'> & { text: string; checked: boolean }) {
  const { kind, required } = field;
  if (kind === 'signature' || kind === 'initials') return { disabled: busy || !appearance, label: markAction(kind) };
  const blocked = kind === 'checkbox' ? required && !checked : kind !== 'name' && !text.trim();
  return { disabled: busy || blocked, label: 'Apply value' };
}

export function ApplySigningField(props: ApplyProps & { ui: DocumentsUi }) {
  const { ui } = props;
  const { useT } = ui;
  const t = useT();
  const { field, appearance, close, busy, error, apply } = props;
  const [text, setText] = useState(() => field.kind === 'date' ? new Date().toLocaleDateString('sv-SE') : '');
  const [checked, setChecked] = useState(false);
  const mark = field.kind === 'signature' || field.kind === 'initials';
  const { disabled, label } = applyButton({ field, appearance, text, checked, busy });
  return <SigningDialog ui={ui} title={t('{label} · Page {page}', { label: t(pdfSigningLabels[field.kind]), page: field.page })} close={close} busy={busy}>
    <form className="difm-sign-form" onSubmit={(event) => {
      event.preventDefault();
      if (!disabled) apply(makeApply(field, mark ? appearance : undefined, text, checked));
    }}>
      <p>{appearance?.name ?? (field.signer || t('You'))} · {field.required ? t('Required') : t('Optional')}</p>
      <ApplyInput {...props} text={text} checked={checked} setText={setText} setChecked={setChecked} />
      {mark && appearance && <button type="button" className="difm-button" disabled={busy} onClick={props.adopt}>{t('Use a different signature')}</button>}
      {error && <p role="alert">{t(error)}</p>}
      <div className="difm-pdf-controls">
        <button type="button" className="difm-button" disabled={busy} onClick={close}>{t('Cancel')}</button>
        <button className="difm-button is-primary" disabled={disabled}>{t(label)}</button>
      </div>
    </form>
  </SigningDialog>;
}
