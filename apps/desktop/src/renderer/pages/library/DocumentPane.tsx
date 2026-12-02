import { useT } from '@jini-ai/ui';
import { IconButton } from '../../components/IconButton.tsx';
import { useCallback, useState } from 'react';
import type { NoteDraft } from '@difm/notes';
import type { LibraryEntry, LibraryPreview, NotesBridge } from '../../../contracts/notes.ts';
import { Backlinks } from '../notes/Backlinks.tsx';
import { NoteEditor, openSavedNote } from '../notes/NoteEditor.tsx';
import { copySource, type CopySourceOutcome, useNotesRead } from '../notes/shared.ts';
import '../notes/notes.css';
import './linked-documents.css';

function ImagePreview({ bridge, entry }: { bridge: NotesBridge; entry: LibraryEntry }) {
  const t = useT();
  const read = useCallback(() => bridge.image({ id: entry.id }), [bridge, entry.id]);
  const result = useNotesRead({ bridge, read, live: false });
  if (result?.error) return <p role="alert">{t(result.error)}</p>;
  return result?.value ? <img className="difm-library-image" src={result.value} alt={entry.title} /> : <p role="status">{t('Loading image…')}</p>;
}

function draftFromDocument({ source, entry }: { source: LibraryPreview; entry: LibraryEntry }): NoteDraft {
  const body = source.markdown ? source.text : source.text.replace(/[\\`*_[\]<>#|]/gu, '\\$&');
  return { body: body.slice(0, 120_000), title: source.title.slice(0, 160), tags: [], links: [{ kind: entry.kind, id: entry.id }] };
}

function DocumentText({ bridge, entry, copy }: { bridge: NotesBridge; entry: LibraryEntry; copy: typeof copySource }) {
  const t = useT();
  const read = useCallback(() => bridge.preview({ id: entry.id, kind: entry.kind }), [bridge, entry.id, entry.kind]);
  const result = useNotesRead({ bridge, read, live: false });
  const [draft, setDraft] = useState<NoteDraft>();
  const [status, setStatus] = useState<CopySourceOutcome>();
  if (result?.error) return <p role="alert">{t(result.error)}</p>;
  const source = result?.value;
  if (!source) return <p role="status">{t('Reading document…')}</p>;
  if (draft) return <>
    <button type="button" className="difm-button" onClick={() => setDraft(undefined)}>{t('Back to source')}</button>
    <NoteEditor bridge={bridge} initial={draft} onSaved={openSavedNote} onRemoved={() => setDraft(undefined)} />
  </>;
  return <>
    <div className="difm-page-actions">
      <IconButton label={t('Copy chat reference')} icon="file-copy-line" onClick={() => void copy({ source: entry }).then(setStatus)} />
      <button className="difm-button" type="button" onClick={() => setDraft(draftFromDocument({ source, entry }))}>
        {source.truncated ? t('Edit excerpt as note') : t('Edit as linked note')}
      </button>
    </div>
    {status && <p role="status">{t(status.copied ? 'Reference copied. Paste it into your chat message.'
      : 'Paste this reference into chat: {reference}', { reference: status.reference })}</p>}
    {source.truncated && <p role="status">{t('Showing the first 120,000 characters. The assistant can read further by requesting more excerpts.')}</p>}
    <pre className="difm-library-text">{source.text}</pre>
  </>;
}

export function DocumentPane({ bridge, entry, copy }: { bridge: NotesBridge; entry: LibraryEntry; copy: typeof copySource }) {
  return <section className="difm-card difm-library-item">
    {entry.image ? <ImagePreview bridge={bridge} entry={entry} /> : <DocumentText bridge={bridge} entry={entry} copy={copy} />}
    <Backlinks bridge={bridge} link={entry} />
  </section>;
}
