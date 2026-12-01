import { useCallback, useState } from 'react';
import type { LibraryEntry, NotesBridge } from '../../../contracts/notes.ts';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { DocumentPane } from './DocumentPane.tsx';
import { copySource, linkHref, notesError, useNotesRead, useRecordId } from '../notes/shared.ts';
import '../notes/notes.css';
import './linked-documents.css';

function LibraryList({ bridge }: { bridge: NotesBridge }) {
  const [query, setQuery] = useState('');
  const read = useCallback(() => bridge.listLibrary({ query }), [bridge, query]);
  const result = useNotesRead({ bridge, read });
  return <>
    <label className="difm-note-search">Search Library <input type="search" value={query} maxLength={240} onChange={(event) => setQuery(event.target.value)} /></label>
    {result?.error && <p role="alert">{result.error}</p>}
    {result?.value ? <LibraryRows entries={result.value} /> : !result?.error && <p role="status">Loading Library…</p>}
  </>;
}

function LibraryRows({ entries }: { entries: LibraryEntry[] }) {
  if (!entries.length) return <EmptyState title="No Library items found" hint="Import a document or image, open a PDF, or create a note." />;
  return <ul className="difm-card-list difm-note-list">{entries.map((entry) =>
    <li key={`${entry.kind}:${entry.id}`} className="difm-card">
      <a href={linkHref(entry)}>{entry.title}</a><small>{entry.format}{entry.shared ? ' · Shared' : ''}</small>
    </li>)}</ul>;
}

function DocumentEntry({ bridge, id }: { bridge: NotesBridge; id: string }) {
  const read = useCallback(() => bridge.getDocument({ id }), [bridge, id]);
  const result = useNotesRead({ bridge, read });
  if (result?.error) return <p role="alert">{result.error}</p>;
  return result?.value ? <DocumentPane bridge={bridge} entry={result.value} copy={copySource} /> : <p role="status">Loading document…</p>;
}

function LibraryWorkspace({ bridge }: { bridge: NotesBridge }) {
  const id = useRecordId({ route: 'library' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const choose = async () => {
    setBusy(true);
    setError('');
    try {
      const item = await bridge.importFile();
      if (item) location.hash = linkHref(item);
    } catch (error) { setError(notesError({ error })); }
    finally { setBusy(false); }
  };
  return <div className="difm-page difm-library-page">
    <PageHeading title="Library" actions={id ? <a className="difm-button" href="#/library">Back to Library</a> : <>
      <a className="difm-button" href="#/pdfs">Open PDFs</a>
      <button type="button" className="difm-button is-primary" disabled={busy} onClick={() => void choose()}>{busy ? 'Importing…' : 'Import file'}</button>
    </>} />
    {error && <p role="alert">{error}</p>}
    {id ? <DocumentEntry key={id} id={id} bridge={bridge} /> : <LibraryList bridge={bridge} />}
  </div>;
}

export default function LibraryPage({ bridge }: { bridge?: NotesBridge }) {
  return bridge ? <LibraryWorkspace bridge={bridge} /> : <EmptyState title="Open Do It For Me in Electron to manage Library files" />;
}
