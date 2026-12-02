import { useState } from 'react';
import { deckTitle } from '../../../contracts/slides.ts';
import { SlideModal } from './SlideModal.tsx';
import { slideError } from './live-decks.ts';

export function DeckTitleDialog({ title, onSave, onClose }: {
  title?: string; onSave: (title: string) => Promise<void>; onClose: () => void;
}) {
  const [value, setValue] = useState(title ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = title === undefined ? 'New deck' : 'Rename deck';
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
  return <SlideModal title={heading} onClose={onClose} onKeyDown={(event) => {
    if (busy && event.key === 'Escape') event.preventDefault();
  }}>
    <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="difm-slide-dialog-header"><h2>{heading}</h2></div>
      <label>Deck title<input autoFocus required maxLength={120} value={value} disabled={busy}
        onChange={(event) => setValue(event.currentTarget.value)} /></label>
      {error && <p role="alert">{error}</p>}
      <div className="difm-slide-actions">
        <button type="submit" className="difm-button is-primary" disabled={busy || !value.trim()}>{title === undefined ? 'Create deck' : 'Save title'}</button>
        <button type="button" className="difm-button" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
    </form>
  </SlideModal>;
}
