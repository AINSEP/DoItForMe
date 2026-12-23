import { useCallback, useRef, useState } from 'react';
import { noteDraft, type NotesOperations } from '@difm/contracts';
import type { Note, NoteLink } from '@jini-ai/office/notes';
import { Backlinks } from './Backlinks.js';
import { NoteLinks } from './NoteLinks.js';
import type { NotesUi } from './ports.js';
import './notes.css';

export function QuickNoteDetails({ id, notes, ui, close }: { id: string; notes: NotesOperations; ui: NotesUi; close: () => void }) {
  const { useT, IconButton } = ui;
  const t = useT();
  return <aside className="difm-quick-note-details" aria-label={t('Note links and tags')}
    onKeyDown={(event) => { if (event.key === 'Escape' && !event.defaultPrevented) { event.stopPropagation(); close(); } }}>
    <header><h2>{t('Note links and tags')}</h2><IconButton autoFocus icon="close-line" label={t('Close')} onClick={close} /></header>
    <NoteDetails ui={ui} notes={notes} id={id} />
  </aside>;
}

function NoteDetails({ notes, id, ui }: { notes: NotesOperations; id: string; ui: NotesUi }) {
  const { useT, useNotesRead } = ui;
  const t = useT();
  const read = useCallback(() => notes.get({ id }), [notes, id]);
  const result = useNotesRead({ bridge: notes, read });
  if (result?.error) return <p role="alert">{t(result.error)}</p>;
  if (!result?.value) return <p role="status">{t('Opening note details…')}</p>;
  return <NoteMetadata ui={ui} key={result.value.id} notes={notes} note={result.value} />;
}

type Details = { base: Note; tags: string; links: NoteLink[]; message: string };

const tagList = (text: string) => text.split(',').map((tag) => tag.trim()).filter(Boolean);
const linkList = (links: NoteLink[]) => links.map(({ kind, id }) => `${kind}:${id}`);

/** Keeps an edited field and takes an outside change to an untouched one. A clash keeps the edit and says so. */
function followField<T>({ mine, base, theirs, read }: { mine: T; base: T; theirs: T; read: (value: T) => string[] }) {
  const [edited, was, now] = [mine, base, theirs].map((value) => JSON.stringify(read(value)));
  if (now === was || now === edited) return { value: mine, clash: false };
  if (edited === was) return { value: theirs, clash: false };
  return { value: mine, clash: true };
}

// A body save moves the revision too, so a new revision must not throw away unsaved details.
function followNote({ base, tags, links, message }: Details, note: Note): Details {
  const nextTags = followField({ mine: tags, base: base.tags.join(', '), theirs: note.tags.join(', '), read: tagList });
  const nextLinks = followField({ mine: links, base: base.links, theirs: note.links, read: linkList });
  const clash = nextTags.clash || nextLinks.clash;
  return { base: note, tags: nextTags.value, links: nextLinks.value,
    message: clash ? 'Tags or links changed elsewhere. Save details to keep yours.' : message };
}

function NoteMetadata({ notes, note, ui }: { notes: NotesOperations; note: Note; ui: NotesUi }) {
  const { useT, notesError } = ui;
  const t = useT();
  const [details, setDetails] = useState<Details>(() => ({ base: note, tags: note.tags.join(', '), links: note.links, message: '' }));
  if (details.base.revision !== note.revision) setDetails(followNote(details, note));
  const { tags, links, message } = details;
  const edit = (change: Partial<Details>) => setDetails((old) => ({ ...old, ...change }));
  const report = (message: string) => edit({ message });
  // A second press while the first save runs would write on a revision that has already moved.
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (saving.current) return;
    const { updatedAt: _updated, ...draft } = note;
    const next = tagList(tags);
    if (!noteDraft.shape.tags.safeParse(next).success) { report('Use up to 30 tags, each no longer than 48 characters.'); return; }
    saving.current = true;
    setBusy(true);
    try {
      await ui.mutateNote({ ...draft, operation: 'update', links, tags: next });
      report('Note details saved.');
    } catch (error) { report(notesError({ error })); }
    finally { saving.current = false; setBusy(false); }
  };
  return <form className="difm-office-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
    <label>{t('Tags')} <input value={tags} onChange={(event) => edit({ tags: event.target.value })} /></label>
    <NoteLinks ui={ui} bridge={notes} links={links} exclude={note.id} onChange={({ links }) => edit({ links })} />
    <Backlinks ui={ui} bridge={notes} link={{ kind: 'note', id: note.id }} />
    <button type="submit" className="difm-button" aria-disabled={busy}>{t('Save details')}</button>
    {message && <p role="status">{t(message)}</p>}
  </form>;
}
