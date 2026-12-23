import { useCallback } from 'react';
import type { NotesOperations } from '@difm/contracts';
import type { NoteLink } from '@jini-ai/office/notes';
import type { NotesUi } from './ports.js';

export function Backlinks({ bridge, link: { kind, id }, ui }: { bridge: NotesOperations; link: NoteLink; ui: NotesUi }) {
  const { useT, useNotesRead, linkHref } = ui;
  const t = useT();
  const read = useCallback(() => bridge.backlinks({ kind, id }), [bridge, id, kind]);
  const result = useNotesRead({ bridge, read });
  if (result?.error) return <p role="alert">{t(result.error)}</p>;
  if (!result?.value?.length) return null;
  return <section className="difm-note-backlinks">
    <h3>{t('Backlinks')}</h3>
    <ul>{result.value.map((note) => <li key={note.id}><a href={linkHref({ kind: 'note', id: note.id })}>{note.title}</a></li>)}</ul>
  </section>;
}
