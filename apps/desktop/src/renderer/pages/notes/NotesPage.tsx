import { useI18n, useT } from '@jini-ai/ui';
import { Glyph, IconButton } from '../../components/IconButton.tsx';
import { useCallback, useState } from 'react';
import type { Note, NoteSummary } from '@difm/notes';
import type { NotesBridge } from '../../../contracts/notes.ts';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { NoteEditor, openSavedNote } from './NoteEditor.tsx';
import { linkHref, useNotesRead, useRecordId } from './shared.ts';
import './notes.css';

function NoteLibrary({ bridge }: { bridge: NotesBridge }) {
  const t = useT();
  const [query, setQuery] = useState('');
  const read = useCallback(() => bridge.search({ query }), [bridge, query]);
  const result = useNotesRead({ bridge, read });
  return <>
    <label className="difm-note-search">{t('Search notes')}<input type="search" value={query} maxLength={240} onChange={(event) => setQuery(event.target.value)} /></label>
    {result?.error && <p role="alert">{result.error}</p>}
    {result?.value ? <NoteResults notes={result.value.notes} /> : !result?.error && <p role="status">{t('Loading notes…')}</p>}
    {result?.value?.truncated && <p role="status">{t('Showing the first 50 matches. Refine your search to see other notes.')}</p>}
  </>;
}

function NoteResults({ notes }: { notes: NoteSummary[] }) {
  const { locale, t } = useI18n();
  if (!notes.length) return <EmptyState title={t('No notes found')} />;
  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  return <ul className="difm-card-list difm-note-list">{notes.map(({ id, title, tags, updatedAt }) =>
    <li className="difm-card" key={id}><a href={linkHref({ kind: 'note', id })}>{title}</a>
      <time dateTime={new Date(updatedAt).toISOString()}>{format.format(updatedAt)}</time>
      {!!tags.length && <span>{tags.join(' · ')}</span>}
    </li>)}</ul>;
}

function OpenNote({ bridge, id }: { bridge: NotesBridge; id: string }) {
  const t = useT();
  const read = useCallback(() => bridge.get({ id }), [bridge, id]);
  const result = useNotesRead({ bridge, read, live: false });
  const [saved, setSaved] = useState<Note>();
  const note = saved ?? result?.value;
  if (result?.error) return <p role="alert">{result.error}</p>;
  if (!note) return <p role="status">{t('Loading note…')}</p>;
  return <NoteEditor bridge={bridge} note={note} onSaved={setSaved} onRemoved={() => { location.hash = '#/notes'; }} />;
}

export default function NotesPage({ bridge }: { bridge?: NotesBridge }) {
  const t = useT();
  const id = useRecordId({ route: 'notes' });
  const [create, setCreate] = useState(false);
  if (!bridge) return <EmptyState title={t('Open Do It For Me in Electron to manage notes')} />;
  return <div className="difm-page difm-notes-page">
    <PageHeading title={t('Notes')} actions={id || create
      ? <a className="difm-icon-button" href="#/notes" onClick={() => setCreate(false)} aria-label={t('Back to notes')} title={t('Back to notes')}><Glyph name="arrow-left-line" /></a>
      : <button type="button" className="difm-button is-primary" onClick={() => setCreate(true)}><Glyph name="add-line" />{t('New note')}</button>} />
    {id ? <OpenNote key={id} id={id} bridge={bridge} /> : create
      ? <NoteEditor bridge={bridge} onSaved={(note) => { setCreate(false); openSavedNote(note); }} onRemoved={() => setCreate(false)} />
      : <NoteLibrary bridge={bridge} />}
  </div>;
}
