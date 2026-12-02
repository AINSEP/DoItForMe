import { useT } from '@jini-ai/ui';
import { useCallback, useState } from 'react';
import type { Note, NoteLink } from '@difm/notes';
import type { NotesBridge } from '../../../contracts/notes.ts';
import { readBridge } from '../../bridge.ts';
import { IconButton } from '../../components/IconButton.tsx';
import { PageDialog } from '../../views/PageDialog.tsx';
import { Backlinks } from '../notes/Backlinks.tsx';
import { NoteLinks } from '../notes/NoteLinks.tsx';
import { notesError, useNotesRead } from '../notes/shared.ts';
import '../notes/notes.css';

export function QuickNoteDetails({ id }: { id: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const notes = readBridge({ win: window })?.notes;
  if (!notes) return null;
  return <>
    <IconButton label={t('Note links and tags')} icon="links-line" onClick={() => setOpen(true)} />
    {open && <PageDialog title={t('Note links and tags')} close={() => setOpen(false)}>
      <NoteDetails notes={notes} id={id} />
    </PageDialog>}
  </>;
}

function NoteDetails({ notes, id }: { notes: NotesBridge; id: string }) {
  const t = useT();
  const read = useCallback(() => notes.get({ id }), [notes, id]);
  const result = useNotesRead({ bridge: notes, read });
  if (result?.error) return <p role="alert">{result.error}</p>;
  if (!result?.value) return <p role="status">{t('Opening note details…')}</p>;
  return <NoteMetadata key={result.value.revision} notes={notes} note={result.value} />;
}

function NoteMetadata({ notes, note }: { notes: NotesBridge; note: Note }) {
  const t = useT();
  const [tags, setTags] = useState(note.tags.join(', '));
  const [links, setLinks] = useState<NoteLink[]>(note.links);
  const [message, report] = useState('');
  const save = async () => {
    try {
      const { updatedAt: _updated, ...draft } = note;
      await notes.mutate({ ...draft, operation: 'update', links, tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean) });
      report('Note details saved.');
    } catch (error) { report(notesError({ error })); }
  };
  return <form className="difm-office-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
    <label>{t('Tags')} <input value={tags} onChange={(event) => setTags(event.target.value)} /></label>
    <NoteLinks bridge={notes} links={links} exclude={note.id} onChange={({ links }) => setLinks(links)} />
    <Backlinks bridge={notes} link={{ kind: 'note', id: note.id }} />
    <button type="submit" className="difm-button">{t('Save details')}</button>
    {message && <p role="status">{message}</p>}
  </form>;
}
