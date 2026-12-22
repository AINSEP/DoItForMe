import { useT } from '@jini-ai/ui';
import { readLegacyNoteImage } from '../bridge.ts';
import { IconButton } from './IconButton.tsx';
import { useCallback, useState } from 'react';
import type { NoteDraft } from '@difm/contracts';
import type { LibraryEntry, LibraryPreview, NotesBridge } from '../../contracts/notes.ts';
import { Backlinks, NoteEditor, openSavedNote } from '../composition/notes-office.tsx';
import { copySource, type CopySourceOutcome, useNotesRead } from './notes.ts';
import './linked-documents.css';

function PreviewFailure({ message, retry, useTHook = useT }: { message: string; retry: () => void; useTHook?: typeof useT }) {
  const t = useTHook();
  return <>
    <p role="alert">{t(message)}</p>
    <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button>
  </>;
}

function ImagePreview({ bridge, entry, retry, useTHook = useT, useRead = useNotesRead }: { bridge: NotesBridge; entry: LibraryEntry; retry: () => void; useTHook?: typeof useT; useRead?: typeof useNotesRead }) {
  const t = useTHook();
  const read = useCallback(() => readLegacyNoteImage({ bridge, id: entry.id }), [bridge, entry.id]);
  const result = useRead({ bridge, read, live: false });
  if (result?.error) return <PreviewFailure message={result.error} retry={retry} />;
  return result?.value ? <img className="difm-library-image" src={result.value} alt={entry.title} /> : <p role="status">{t('Loading image…')}</p>;
}

function draftFromDocument({ source, entry }: { source: LibraryPreview; entry: LibraryEntry }): NoteDraft {
  const body = source.markdown ? source.text : source.text.replace(/[\\`*_[\]<>#|]/gu, '\\$&');
  return { body: body.slice(0, 120_000), title: source.title.slice(0, 160), tags: [], links: [{ kind: entry.kind, id: entry.id }] };
}

function DocumentText({ bridge, entry, copy, retry, useTHook = useT, useRead = useNotesRead }: { bridge: NotesBridge; entry: LibraryEntry; copy: typeof copySource; retry: () => void; useTHook?: typeof useT; useRead?: typeof useNotesRead }) {
  const t = useTHook();
  const read = useCallback(() => bridge.preview({ id: entry.id, kind: entry.kind }), [bridge, entry.id, entry.kind]);
  const result = useRead({ bridge, read, live: false });
  const [draft, setDraft] = useState<NoteDraft>();
  const [status, setStatus] = useState<CopySourceOutcome>();
  if (result?.error) return <PreviewFailure message={result.error} retry={retry} />;
  const source = result?.value;
  if (!source) return <p role="status">{t('Reading document…')}</p>;
  if (draft) return <>
    <button type="button" className="difm-button" onClick={() => setDraft(undefined)}>{t('Back to source')}</button>
    <NoteEditor bridge={bridge} initial={draft} onSaved={openSavedNote} onRemoved={() => setDraft(undefined)} />
  </>;
  return <SourceActions source={source} entry={entry} status={status} copy={copy} setStatus={setStatus} setDraft={setDraft} />;
}

function SourceActions({ source, entry, status, copy, setStatus, setDraft, useTHook = useT }: {
  source: LibraryPreview; entry: LibraryEntry; status?: CopySourceOutcome; copy: typeof copySource;
  setStatus: (outcome: CopySourceOutcome) => void; setDraft: (draft: NoteDraft) => void; useTHook?: typeof useT;
}) {
  const t = useTHook();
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
  // A new key remounts the preview, which reads the file again.
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((current) => current + 1);
  return <section className="difm-card difm-library-item">
    {entry.image ? <ImagePreview key={attempt} bridge={bridge} entry={entry} retry={retry} />
      : <DocumentText key={attempt} bridge={bridge} entry={entry} copy={copy} retry={retry} />}
    <Backlinks bridge={bridge} link={entry} />
  </section>;
}
