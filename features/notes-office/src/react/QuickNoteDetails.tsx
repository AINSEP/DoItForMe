import { useCallback, useState } from 'react';
import type { Note, NoteLink, NotesOperations } from '@difm/contracts';
import { Backlinks } from './Backlinks.js';
import { NoteLinks } from './NoteLinks.js';
import type { NotesUi } from './ports.js';
import './notes.css';

export function QuickNoteDetails({ id, notes, ui, close }: { id: string; notes: NotesOperations; ui: NotesUi; close: () => void }) {
  const { useT, IconButton } = ui;
  const t = useT();
  return <aside className="difm-quick-note-details" aria-label={t('Note links and tags')}
    onKeyDown={(event) => { if (event.key === 'Escape' && !event.defaultPrevented) { event.stopPropagation(); close(); } }}>
    <IconButton autoFocus icon="close-line" label={t('Close')} onClick={close} />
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
  return <NoteMetadata ui={ui} key={result.value.revision} notes={notes} note={result.value} />;
}

function NoteMetadata({ notes, note, ui }: { notes: NotesOperations; note: Note; ui: NotesUi }) {
  const { useT, notesError } = ui;
  const t = useT();
  const [tags, setTags] = useState(note.tags.join(', '));
  const [links, setLinks] = useState<NoteLink[]>(note.links);
  const [message, report] = useState('');
  const save = async () => {
    try {
      const { updatedAt: _updated, ...draft } = note;
      await ui.mutateNote({ ...draft, operation: 'update', links, tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean) });
      report('Note details saved.');
    } catch (error) { report(notesError({ error })); }
  };
  return <form className="difm-office-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
    <label>{t('Tags')} <input value={tags} onChange={(event) => setTags(event.target.value)} /></label>
    <NoteLinks ui={ui} bridge={notes} links={links} exclude={note.id} onChange={({ links }) => setLinks(links)} />
    <Backlinks ui={ui} bridge={notes} link={{ kind: 'note', id: note.id }} />
    <button type="submit" className="difm-button">{t('Save details')}</button>
    {message && <p role="status">{t(message)}</p>}
  </form>;
}
