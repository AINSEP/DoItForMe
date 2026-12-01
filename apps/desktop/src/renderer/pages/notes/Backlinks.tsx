import { useCallback } from 'react';
import type { NoteLink } from '@difm/notes';
import type { NotesBridge } from '../../../contracts/notes.ts';
import { linkHref, useNotesRead } from './shared.ts';

export function Backlinks({ bridge, link: { kind, id } }: { bridge: NotesBridge; link: NoteLink }) {
  const read = useCallback(() => bridge.backlinks({ kind, id }), [bridge, id, kind]);
  const result = useNotesRead({ bridge, read });
  if (result?.error) return <p role="alert">{result.error}</p>;
  if (!result?.value?.length) return null;
  return <section className="difm-note-backlinks">
    <h3>Backlinks</h3>
    <ul>{result.value.map((note) => <li key={note.id}><a href={linkHref({ kind: 'note', id: note.id })}>{note.title}</a></li>)}</ul>
  </section>;
}
