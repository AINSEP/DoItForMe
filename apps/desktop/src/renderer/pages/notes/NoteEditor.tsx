import { useState } from 'react';
import { RichTextEditor } from '@difm/editor';
import type { Note, NoteDraft, NoteLink } from '@difm/notes';
import type { NotesBridge, NotesMutation } from '../../../contracts/notes.ts';
import { Backlinks } from './Backlinks.tsx';
import { NoteLinks } from './NoteLinks.tsx';
import { copySource, linkHref, notesError, useImageSource } from './shared.ts';
import '@difm/editor/style.css';

type EditorProps = { bridge: NotesBridge; note?: Note; initial?: NoteDraft; onSaved(input: Note): void; onRemoved(): void };

const empty: NoteDraft = { title: '', body: '', tags: [], links: [] };

function buildMutation({ draft, note, remove }: { draft: NoteDraft; note?: Note; remove: boolean }): NotesMutation {
  if (!note) return { ...draft, operation: 'create' };
  const { id, revision } = note;
  return remove ? { operation: 'remove', id, revision } : { ...draft, operation: 'update', id, revision };
}

function useNoteDraft({ bridge, note, initial, onSaved, onRemoved }: EditorProps) {
  const seed = note ?? initial ?? empty;
  const [title, setTitle] = useState(seed.title);
  const [body, setBody] = useState(seed.body);
  const [tags, setTags] = useState(seed.tags.join(', '));
  const [links, setLinks] = useState<NoteLink[]>(seed.links);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const save = async ({ remove = false }: { remove?: boolean }) => {
    setBusy(true);
    setStatus('');
    const draft = { title, body, tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean), links };
    try {
      const saved = await bridge.mutate(buildMutation({ draft, note, remove }));
      if (saved) { onSaved(saved); setStatus('Note saved.'); }
      else onRemoved();
    } catch (error) { setStatus(notesError({ error })); }
    finally { setBusy(false); }
  };
  return { title, setTitle, body, setBody, tags, setTags, links, setLinks, busy, status, setStatus, save };
}

function NoteActions({ view, note }: { view: ReturnType<typeof useNoteDraft>; note?: Note }) {
  const [confirm, setConfirm] = useState(false);
  return <div className="difm-page-actions">
    <button type="submit" className="difm-button is-primary" disabled={view.busy || !view.title.trim()}>Save note</button>
    {note && <button className="difm-button" type="button" onClick={() => {
      void copySource({ source: { kind: 'note', id: note.id } }).then(view.setStatus);
    }}>Copy chat reference</button>}
    {note && <button className="difm-button" type="button" disabled={view.busy} onClick={() => {
      if (confirm) void view.save({ remove: true });
      else setConfirm(true);
    }}>{confirm ? 'Confirm deletion' : 'Delete note'}</button>}
    {confirm && <button className="difm-button" type="button" onClick={() => setConfirm(false)}>Keep note</button>}
  </div>;
}

export function NoteEditor(props: EditorProps) {
  const { bridge, note, initial } = props;
  const view = useNoteDraft(props);
  const imageSource = useImageSource({ bridge });
  return <form className="difm-card difm-note-editor" onSubmit={(event) => { event.preventDefault(); void view.save({}); }}>
    <div className="difm-note-fields">
      <label>Title<input value={view.title} maxLength={160} onChange={(event) => view.setTitle(event.target.value)} /></label>
      <label>Tags <input placeholder="Separate tags with commas" value={view.tags} onChange={(event) => view.setTags(event.target.value)} /></label>
    </div>
    <RichTextEditor initialMarkdown={note?.body ?? initial?.body ?? ''} onChange={({ markdown }) => view.setBody(markdown)} imageSource={imageSource} />
    <NoteLinks bridge={bridge} links={view.links} exclude={note?.id} onChange={({ links }) => view.setLinks(links)} />
    <NoteActions note={note} view={view} />
    {view.status && <p role="status">{view.status}</p>}
    {note && <Backlinks bridge={bridge} link={{ kind: 'note', id: note.id }} />}
  </form>;
}

export function openSavedNote({ id }: { id: string }) {
  location.hash = linkHref({ kind: 'note', id });
}
