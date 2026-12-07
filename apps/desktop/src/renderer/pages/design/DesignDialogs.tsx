import { useT } from '@jini-ai/ui';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { boardTitle, designFonts, styleGuide, type StyleGuide } from '../../../contracts/design.ts';
import { DialogX } from '../../components/WorkspaceDialog.tsx';
import { designError } from './live-design.ts';

export function DesignModal({ title, onClose, children, className = '' }: {
  title: string; onClose: () => void; children: ReactNode; className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.showModal();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={dialog} aria-label={title} className={`difm-design-modal ${className}`} onClose={onClose}
    onKeyDown={(event) => { if (event.key === 'Escape') event.stopPropagation(); }}>
    <DialogX onClose={onClose} />
    {children}
  </dialog>;
}

/** Runs one save at a time and keeps its error message for the dialog. */
export function useSave(onClose: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (work: () => Promise<unknown>, fallback: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await work(); onClose(); } catch (problem) { setError(designError(problem, fallback)); } finally { setBusy(false); }
  };
  return { busy, error, setError, run };
}

export function DialogActions({ busy, label, onClose, disabled }: { busy: boolean; label: string; onClose: () => void; disabled?: boolean }) {
  const t = useT();
  return <div className="difm-design-actions">
    <button type="submit" className="difm-button is-primary" disabled={busy || disabled}>{label}</button>
    <button type="button" className="difm-button" disabled={busy} onClick={onClose}>{t('Cancel')}</button>
  </div>;
}

export function TitleDialog({ title, onSave, onClose }: { title?: string; onSave: (title: string) => Promise<void>; onClose: () => void }) {
  const t = useT();
  const [value, setValue] = useState(title ?? '');
  const save = useSave(onClose);
  const heading = title === undefined ? t('New board') : t('Rename board');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = boardTitle.safeParse(value);
    if (!parsed.success) { save.setError('Enter a board title between 1 and 120 characters.'); return; }
    void save.run(() => onSave(parsed.data), 'Could not save the board title.');
  };
  return <DesignModal title={heading} onClose={onClose}>
    <form onSubmit={submit}>
      <h2>{heading}</h2>
      <label>{t('Board title')}<input autoFocus required maxLength={120} value={value} disabled={save.busy} onChange={(event) => setValue(event.currentTarget.value)} /></label>
      {save.error && <p role="alert">{t(save.error)}</p>}
      <DialogActions busy={save.busy} label={title === undefined ? t('Create board') : t('Save title')} onClose={onClose} disabled={!value.trim()} />
    </form>
  </DesignModal>;
}

const colorLabels: Record<keyof StyleGuide['colors'], string> = {
  primary: 'Primary', accent: 'Accent', background: 'Background', surface: 'Surface', ink: 'Text', muted: 'Muted text', border: 'Borders',
};

export function ColorFields({ value, onChange }: { value: StyleGuide['colors']; onChange: (colors: StyleGuide['colors']) => void }) {
  const t = useT();
  return <fieldset className="difm-design-colors"><legend>{t('Colors')}</legend>
    {(Object.keys(colorLabels) as (keyof StyleGuide['colors'])[]).map((key) =>
      <label key={key}><input type="color" value={value[key]} onChange={(event) => onChange({ ...value, [key]: event.currentTarget.value })} />{t(colorLabels[key])}</label>)}
  </fieldset>;
}

function FontField({ label, value, onChange }: { label: string; value: StyleGuide['fonts']['body']; onChange: (font: StyleGuide['fonts']['body']) => void }) {
  return <label>{label}<select value={value} onChange={(event) => onChange(styleGuide.shape.fonts.shape.body.parse(event.currentTarget.value))}>
    {designFonts.map((font) => <option key={font} value={font}>{font}</option>)}
  </select></label>;
}

export function ShapeFields({ draft, update }: { draft: StyleGuide; update: (patch: Partial<StyleGuide>) => void }) {
  const t = useT();
  return <div className="difm-design-style-row">
    <FontField label={t('Heading font')} value={draft.fonts.display} onChange={(display) => update({ fonts: { ...draft.fonts, display } })} />
    <FontField label={t('Body font')} value={draft.fonts.body} onChange={(body) => update({ fonts: { ...draft.fonts, body } })} />
    <label>{t('Corner radius')}<input type="number" min={0} max={40} value={draft.radius} onChange={(event) => update({ radius: Number(event.currentTarget.value) })} /></label>
    <label>{t('Spacing unit')}<input type="number" min={3} max={8} value={draft.spacing} onChange={(event) => update({ spacing: Number(event.currentTarget.value) })} /></label>
  </div>;
}

/** Edits the board style guide; saving restyles every screen. */
export function StyleDialog({ style, onSave, onClose }: { style: StyleGuide; onSave: (style: StyleGuide) => Promise<void>; onClose: () => void }) {
  const t = useT();
  const [draft, setDraft] = useState(style);
  const save = useSave(onClose);
  const update = (patch: Partial<StyleGuide>) => setDraft((previous) => ({ ...previous, ...patch }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = styleGuide.safeParse(draft);
    if (!parsed.success) { save.setError('Check the style guide values.'); return; }
    void save.run(() => onSave(parsed.data), 'Could not save the style guide.');
  };
  return <DesignModal title={t('Style guide')} onClose={onClose} className="is-wide">
    <form onSubmit={submit}>
      <h2>{t('Style guide')}</h2>
      <ColorFields value={draft.colors} onChange={(colors) => update({ colors })} />
      <ShapeFields draft={draft} update={update} />
      <label>{t('Voice and tone')}<textarea rows={2} maxLength={600} value={draft.tone} onChange={(event) => update({ tone: event.currentTarget.value })} /></label>
      {save.error && <p role="alert">{t(save.error)}</p>}
      <DialogActions busy={save.busy} label={save.busy ? t('Restyling screens…') : t('Save and restyle')} onClose={onClose} />
    </form>
  </DesignModal>;
}
