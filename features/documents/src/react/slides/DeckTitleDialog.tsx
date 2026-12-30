import type { DocumentsUi } from '../ports.js';
import { useState } from 'react';
import { deckTitle } from '@difm/contracts';
import { SlideModal } from './SlideModal.js';
import { slideError } from './live-decks.js';

type TitleProps = {
  title?: string; onSave: (title: string) => Promise<void>; onClose: () => void;
} & { ui: DocumentsUi };

export function DeckTitleDialog({ ui, ...props }: Omit<TitleProps, 'title'>) {
  const t = ui.useT();
  return <SlideModal ui={ui} title={t('New deck')} onClose={props.onClose}>
    <DeckTitleForm ui={ui} {...props} />
  </SlideModal>;
}

/** In the toolbar the two actions are icons, so the form fits the line the title was on. */
function TitleActions({ ui, inline, busy, empty, onClose }: { ui: DocumentsUi; inline: boolean; busy: boolean; empty: boolean; onClose: () => void }) {
  const { useT, Glyph } = ui;
  const t = useT();
  const shape = (label: string, name: string, className: string) => inline
    ? { className: 'difm-icon-button', 'aria-label': label, title: label, children: <Glyph name={name} size={16} /> }
    : { className, children: label };
  return <div className="difm-slide-actions">
    <button type="submit" disabled={busy || empty} {...shape(inline ? t('Save title') : t('Create deck'), 'check-line', 'difm-button is-primary')} />
    <button type="button" disabled={busy} onClick={onClose} {...shape(t('Cancel'), 'close-line', 'difm-button')} />
  </div>;
}

export function DeckTitleForm({ ui, title, onSave, onClose }: TitleProps) {
  const { useT } = ui;
  const t = useT();
  const [value, setValue] = useState(title ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    if (busy) return;
    const parsed = deckTitle.safeParse(value);
    if (!parsed.success) { setError('Enter a deck title between 1 and 120 characters.'); return; }
    setBusy(true);
    setError('');
    try { await onSave(parsed.data); onClose(); }
    catch (problem) { setError(slideError(problem, 'Could not save the deck title.')); }
    finally { setBusy(false); }
  };
  return <form className={title === undefined ? undefined : 'difm-slide-inline-title'} onSubmit={(event) => { event.preventDefault(); void save(); }}
    onKeyDown={(event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      if (busy) event.preventDefault();
      else if (title !== undefined) onClose();
    }}>
      <input aria-label={t('Deck title')} placeholder={t('Deck title')} autoFocus required maxLength={120} value={value} disabled={busy}
        onChange={(event) => setValue(event.currentTarget.value)} />
      {error && <p role="alert">{t(error)}</p>}
      <TitleActions ui={ui} inline={title !== undefined} busy={busy} empty={!value.trim()} onClose={onClose} />
  </form>;
}
