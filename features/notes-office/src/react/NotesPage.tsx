import { useCallback, useState } from 'react';
import type { NotesOperations } from '@difm/contracts';
import type { Note, NoteSummary } from '@jini-ai/office/notes';
import { NoteEditor } from './NoteEditor.js';
import type { NotesUi } from './ports.js';
import './notes.css';

function NoteLibrary({ bridge, ui }: { bridge: NotesOperations; ui: NotesUi }) {
  const { useT, useNotesRead } = ui;
  const t = useT();
  const [query, setQuery] = useState('');
  const read = useCallback(() => bridge.search({ query }), [bridge, query]);
  const result = useNotesRead({ bridge, read });
  return <>
    <label className="difm-note-search">{t('Search notes')}<input type="search" value={query} maxLength={240} onChange={(event) => setQuery(event.target.value)} /></label>
    {result?.error && <p role="alert">{t(result.error)}</p>}
    {result?.value ? <NoteResults ui={ui} notes={result.value.notes} searching={query !== ''} /> : !result?.error && <p role="status">{t('Loading notes…')}</p>}
    {result?.value?.truncated && <p role="status">{t('Showing the first 50 matches. Refine your search to see other notes.')}</p>}
  </>;
}

function NoteResults({ notes, searching, ui }: { notes: NoteSummary[]; searching: boolean; ui: NotesUi }) {
  const { useI18n, EmptyState, pageEntity, linkHref } = ui;
  const { locale, t } = useI18n();
  if (!notes.length) return <EmptyState title={t('No notes found')}
    hint={t(searching ? 'Try a different search.' : 'Choose New note to write your first one.')} />;
  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  return <ul className="difm-card-list difm-note-list">{notes.map(({ id, title, tags, updatedAt, revision }) =>
    <li className="difm-card" key={id} {...pageEntity({ kind: 'note', id, title, revision })}><a href={linkHref({ kind: 'note', id })}>{title}</a>
      <time dateTime={new Date(updatedAt).toISOString()}>{format.format(updatedAt)}</time>
      {!!tags.length && <span>{tags.join(' · ')}</span>}
    </li>)}</ul>;
}

type NoteEdit = { note: Note; dirty: boolean; editorKey: number };

function selectNoteRevision({ edit, latest, error }: { edit?: NoteEdit; latest?: Note; error?: string }): {
  note?: Note; editorKey?: number; error?: string; conflict?: boolean;
} {
  if (edit?.dirty) return { ...edit, conflict: Boolean(error || (latest && latest.revision > edit.note.revision)) };
  if (error) return { error };
  if (edit && (!latest || latest.revision <= edit.note.revision)) return edit;
  return latest ? { note: latest, editorKey: latest.revision } : {};
}

function OpenNote({ bridge, id, ui }: { bridge: NotesOperations; id: string; ui: NotesUi }) {
  const { useT, useNotesRead, navigate } = ui;
  const t = useT();
  const read = useCallback(() => bridge.get({ id }), [bridge, id]);
  const result = useNotesRead({ bridge, read });
  const [edit, setEdit] = useState<NoteEdit>();
  const { note, editorKey, error, conflict } = selectNoteRevision({ edit, latest: result?.value, error: result?.error });
  if (error) return <p role="alert">{t(error)}</p>;
  if (!note || editorKey === undefined) return <p role="status">{t('Loading note…')}</p>;
  return <>
    {conflict && <p role="status">{t('This note changed while you were editing. Your draft is still here.')}
      {' '}<button type="button" className="difm-button" onClick={() => setEdit(undefined)}>{t('Discard draft and reload')}</button>
    </p>}
    <NoteEditor ui={ui} key={editorKey} bridge={bridge} note={note}
      onEdit={() => setEdit({ note, dirty: true, editorKey })}
      onSaved={(saved, { dirty }) => setEdit({ note: saved, dirty, editorKey })}
      onRemoved={() => { navigate('#/notes'); }} />
  </>;
}

export function NotesPage({ bridge, ui }: { bridge?: NotesOperations; ui: NotesUi }) {
  const { useT, useRecordId, navigate, linkHref, EmptyState, Glyph, PageHeading } = ui;
  const t = useT();
  const id = useRecordId({ route: 'notes' });
  const [create, setCreate] = useState(false);
  if (!bridge) return <EmptyState title={t('Open Do It For Me in the desktop app to manage notes')} />;
  return <div className="difm-page difm-notes-page">
    <PageHeading title={t('Notes')} actions={id || create
      ? <a className="difm-icon-button" href="#/notes" onClick={() => setCreate(false)} aria-label={t('Back to notes')} title={t('Back to notes')}><Glyph name="arrow-left-line" /></a>
      : <button type="button" className="difm-button is-primary" onClick={() => setCreate(true)}><Glyph name="add-line" />{t('New note')}</button>} />
    {id ? <OpenNote ui={ui} key={id} id={id} bridge={bridge} /> : create
      ? <NoteEditor ui={ui} bridge={bridge} onSaved={(note) => { setCreate(false); navigate(linkHref({ kind: 'note', id: note.id })); }} onRemoved={() => setCreate(false)} />
      : <NoteLibrary ui={ui} bridge={bridge} />}
  </div>;
}
