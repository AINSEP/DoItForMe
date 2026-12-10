import { useT } from '@jini-ai/ui';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { splitFileName } from '../../core/file-name.js';

type Props = {
  name: string;
  /** Library files keep their extension; the field edits only the part before it. */
  keepExtension: boolean;
  canRename: boolean;
  busy?: boolean;
  as?: 'h1' | 'strong';
  rename: (name: string) => Promise<boolean>;
};

/** A file name that turns into a text field on click. Enter or blur saves, Esc cancels. */
export function InlineName({ name, keepExtension, canRename, busy, as: Tag = 'h1', rename, useTHook = useT }: Props & { useTHook?: typeof useT }) {
  const t = useTHook();
  const parts = keepExtension ? splitFileName(name) : { base: name, extension: '' };
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState('');
  const settled = useRef(false);
  const errorId = useId();
  const start = () => { settled.current = false; setError(''); setDraft(parts.base); };
  const stop = () => { settled.current = true; setDraft(undefined); setError(''); };
  const save = async () => {
    if (draft === undefined || settled.current) return;
    const base = draft.trim();
    if (!base) { setError(t('A name is required. Press Esc to keep the old name.')); return; }
    const next = base + parts.extension;
    if (next === name) return stop();
    settled.current = true;
    if (await rename(next)) stop();
    else settled.current = false;
  };
  if (draft === undefined) {
    if (!canRename) return <Tag className="difm-inline-name-text" title={name}>{name}</Tag>;
    return <Tag className="difm-inline-name-text" title={name}>
      <button type="button" className="difm-inline-name-button" disabled={busy} onClick={start}
        aria-label={t('Rename {name}', { name })} title={t('Click to rename')}>{name}</button>
    </Tag>;
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); stop(); }
  };
  return <form className="difm-inline-name" data-size={Tag} onSubmit={(event) => { event.preventDefault(); void save(); }}>
    <input aria-label={t('File name')} value={draft} maxLength={200 - parts.extension.length} autoFocus disabled={busy}
      aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}
      onFocus={(event) => event.currentTarget.select()} onChange={(event) => { setDraft(event.target.value); setError(''); }}
      onKeyDown={onKeyDown} onBlur={() => void save()} />
    {parts.extension && <span className="difm-inline-name-extension" title={t('The extension stays the same')}>{parts.extension}</span>}
    {error && <span id={errorId} className="difm-inline-name-error" role="alert">{error}</span>}
  </form>;
}
