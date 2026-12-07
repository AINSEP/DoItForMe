import { stickyTextLimit, type StickyNote } from '@difm/notes';
import { useT } from '@jini-ai/ui';
import { useRef, useState, type KeyboardEvent } from 'react';
import { IconButton } from '../../components/IconButton.tsx';
import { stickyDraftControl } from '../../page-publication.ts';
import { taskError } from '../tasks/task-query.ts';

type Edit = { text: string; revision: number };
type EditorProps = {
  note: StickyNote; save: (input: Edit) => Promise<StickyNote>;
  close?: () => Promise<unknown>; convert?: () => Promise<unknown>;
};

function useStickyDraft({ note, save }: EditorProps) {
  const [draft, setDraft] = useState<Edit>();
  const [saved, setSaved] = useState<StickyNote>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const current = saved && saved.revision > note.revision ? saved : note;
  const changed = draft !== undefined && draft.text !== current.text;
  const stale = changed && draft.revision !== current.revision;

  const commit = async (after?: () => Promise<unknown>) => {
    if (pending.current || stale) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      if (changed) { setSaved(await save(draft)); setDraft(undefined); }
      await after?.();
    } catch (problem) { setError(taskError({ error: problem })); }
    finally { pending.current = false; setBusy(false); }
  };
  return { busy, changed, stale, error, commit, text: draft?.text ?? current.text,
    update: (text: string) => setDraft({ text, revision: draft?.revision ?? current.revision }),
    discard: () => { setDraft(undefined); setError(''); } };
}

type Draft = ReturnType<typeof useStickyDraft>;

function editorKeys(event: KeyboardEvent<HTMLTextAreaElement>, draft: Draft) {
  if (event.nativeEvent.isComposing) return;
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    void draft.commit();
  } else if (event.key === 'Escape' && draft.changed && !draft.busy) {
    event.stopPropagation();
    draft.discard();
  }
}

function EditActions({ draft, convert, note }: { draft: Draft; convert: EditorProps['convert']; note: StickyNote }) {
  const t = useT();
  const { busy, stale, changed, error, text } = draft;
  const message = stale ? 'This sticky changed elsewhere. Discard your draft to load the latest text.' : error;
  return <div className="difm-sticky-edit-actions">
    <IconButton icon="check-line" label={t('Save sticky text')} disabled={!changed || busy || stale} onClick={() => { void draft.commit(); }} />
    {changed && <IconButton icon="arrow-go-back-line" label={t('Discard unsaved changes')} disabled={busy} onClick={draft.discard}
      {...(convert ? stickyDraftControl('discard', note, t('Discard unsaved changes')) : {})} />}
    {convert && <IconButton icon="task-line" label={t('Convert sticky to To-do')} disabled={busy || stale || !text.trim()}
      onClick={() => { void draft.commit(convert); }} />}
    {message && <span role="alert">{t(message)}</span>}
  </div>;
}

export function StickyEditor({ note, save, close, convert }: EditorProps) {
  const t = useT();
  const draft = useStickyDraft({ note, save });
  return <div className="difm-sticky-editor">
    {close && <header className="difm-sticky-window-title">
      <span>{t('Sticky')}</span>
      <IconButton icon="close-line" label={t('Close and unpin sticky')} disabled={draft.busy || draft.stale} onClick={() => { void draft.commit(close); }} />
    </header>}
    <textarea aria-label={t('Sticky text')} placeholder={t('Write a quick reminder…')} maxLength={stickyTextLimit}
      {...(convert ? stickyDraftControl('text', note, t('Sticky text')) : {})}
      ref={(el) => { if (close && el && document.activeElement === document.body) el.focus(); }}
      value={draft.text} readOnly={draft.busy}
      onChange={(event) => draft.update(event.target.value)} onKeyDown={(event) => editorKeys(event, draft)} />
    <EditActions draft={draft} convert={convert} note={note} />
  </div>;
}
