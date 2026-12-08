import type { DocumentsUi } from '../ports.js';
import { pdfSigningKinds, pdfSigningLabels, type PdfSigningField, type PdfSigningKind, type PdfSigningSuggestion } from '@difm/pdf';
import { signingDragType } from './PdfSigningPage.js';

const fieldIcons: Record<PdfSigningKind, string> = {
  signature: 'quill-pen-line', initials: 'font-size-2', date: 'calendar-line',
  name: 'user-line', text: 'text', checkbox: 'checkbox-line',
};

type Palette = {
  signer: string; required: boolean; setRequired: (value: boolean) => void; disabled: boolean;
  placement?: PdfSigningKind; select: (kind?: PdfSigningKind) => void; place: () => void;
  detect: () => void; detectingDisabled: boolean; firstField: boolean;
};

export function SigningPalette({ ui, signer, required, setRequired, disabled, placement, select, place, detect, detectingDisabled, firstField }: Palette & { ui: DocumentsUi }) {
  const { useT, IconButton } = ui;
  const t = useT();
  return <div className="difm-sign-palette">
    <div className="difm-sign-palette-head">
      <h3>{t('Add a field')}</h3>
      <IconButton icon="magic-line" label={t('Detect signature fields')} disabled={detectingDisabled} onClick={detect} />
    </div>
    <div className="difm-sign-palette-grid" role="group" aria-label={t('Signing field palette')}>
      {pdfSigningKinds.map((kind) => <IconButton key={kind} className="difm-icon-button difm-sign-palette-tab"
        label={t(pdfSigningLabels[kind])} icon={fieldIcons[kind]} draggable={!disabled && Boolean(signer || kind === 'signature' || kind === 'initials')}
        disabled={disabled || (!signer && kind !== 'signature' && kind !== 'initials')} aria-pressed={placement === kind} onClick={() => select(placement === kind ? undefined : kind)}
        onDragStart={(event) => {
          event.dataTransfer.setData(signingDragType, kind);
          event.dataTransfer.effectAllowed = 'copy';
        }} />)}
    </div>
    {firstField && <p className="difm-sign-hint">{t('Drag a field onto the PDF or select a field and click the page.')}</p>}
    <label className="difm-sign-check"><input type="checkbox" checked={required} disabled={disabled}
      onChange={(event) => setRequired(event.currentTarget.checked)} />{t('Required for new fields')}</label>
    {placement && <div className="difm-pdf-controls">
      <button type="button" className="difm-button" disabled={disabled} onClick={place}>{t('Place in center')}</button>
      <IconButton icon="close-line" label={t('Cancel placement')} onClick={() => select(undefined)} />
    </div>}
  </div>;
}

type Review = {
  suggestions: PdfSigningSuggestion[]; selected: Set<number>; toggle: (index: number) => void; go: (page: number) => void;
  busy: boolean; canAccept: boolean; accept: () => void; close: () => void;
};

export function SigningReview({ ui, suggestions, selected, toggle, go, busy, canAccept, accept, close }: Review & { ui: DocumentsUi }) {
  const { useFormats, IconButton, Glyph } = ui;
  const { t, number } = useFormats();
  return <fieldset className="difm-sign-review">
    <legend>{t('Review detected signature fields')}</legend>
    <ul>{suggestions.map(({ page, label }, i) => <li key={i}>
      <label className="difm-sign-check"><input type="checkbox" checked={selected.has(i)} disabled={busy} onChange={() => toggle(i)} />
        {t('{label} · Page {page}', { label: label || t('Signature'), page: number(page) })}</label>
      <IconButton icon="arrow-right-up-line" label={t('Go to page {page}', { page: number(page) })} onClick={() => go(page)} />
    </li>)}</ul>
    <div className="difm-pdf-controls">
      <button type="button" className="difm-button is-primary" disabled={busy || !canAccept || !selected.size} onClick={accept}>
        <Glyph name="add-line" size={16} />{t('Add selected fields')}</button>
      <IconButton icon="close-line" label={t('Dismiss suggestions')} disabled={busy} onClick={close} />
    </div>
  </fieldset>;
}

export function SigningProgress({ ui, fields }: { fields: PdfSigningField[] } & { ui: DocumentsUi }) {
  const { useFormats } = ui;
  const { t, number } = useFormats();
  const required = fields.filter((field) => field.required);
  const complete = required.filter(({ value }) => value).length;
  if (!fields.length) return null;
  return <span className="difm-sign-badge" role="status">{t('{complete} of {total} required fields complete.',
    { complete: number(complete), total: number(required.length) })}</span>;
}
